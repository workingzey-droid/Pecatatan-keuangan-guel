package site.barapp.guel;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/** Optional periodic check. Only the latest timestamps are fetched, never financial details. */
public final class TransactionJob extends JobService {
    private static final int ID = 4107;
    private static final String CHANNEL = "new_entries";
    private volatile Thread worker;

    static boolean enabled(Context context) {
        return prefs(context).getBoolean("enabled", false)
            && context.getSystemService(JobScheduler.class).getPendingJob(ID) != null;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("notifications", MODE_PRIVATE);
    }

    static boolean allowed(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = nm.getNotificationChannel(CHANNEL);
        return nm.areNotificationsEnabled() &&
            (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    static synchronized boolean configure(Context context, boolean enable) {
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (!enable) {
            prefs(context).edit().clear().apply();
            scheduler.cancel(ID);
            nm.cancel(ID);
            return true;
        }
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Transaksi baru",
            NotificationManager.IMPORTANCE_DEFAULT));
        if (!allowed(context)) return false;
        JobInfo job = new JobInfo.Builder(ID, new ComponentName(context, TransactionJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPeriodic(TimeUnit.MINUTES.toMillis(15))
            .setPersisted(true).build();
        if (scheduler.schedule(job) != JobScheduler.RESULT_SUCCESS) return false;
        prefs(context).edit().putBoolean("enabled", true).putLong("seen", System.currentTimeMillis()).apply();
        return true;
    }

    static synchronized void seen(Context context, long timestamp) {
        SharedPreferences state = prefs(context);
        if (state.getBoolean("enabled", false) && timestamp > state.getLong("seen", 0)) {
            state.edit().putLong("seen", timestamp).apply();
        }
    }

    private static String text(InputStream input) throws IOException {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
            StringBuilder data = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) data.append(line);
            return data.toString();
        }
    }

    private long latest(JSONObject config, String table) throws Exception {
        URL url = new URL(config.getString("url") + "/rest/v1/" + table
            + "?select=created_at&order=created_at.desc&limit=1&household_id=eq." + config.getString("household"));
        HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
        connection.setRequestProperty("apikey", config.getString("key"));
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(8000);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("Cannot refresh");
            JSONArray result = new JSONArray(text(connection.getInputStream()));
            if (result.length() == 0) return 0L;
            return OffsetDateTime.parse(result.getJSONObject(0).getString("created_at")).toInstant().toEpochMilli();
        } finally {
            connection.disconnect();
        }
    }

    private void alert(long newest) {
        synchronized (TransactionJob.class) {
            if (worker != Thread.currentThread() || !enabled(this) || !allowed(this)
                || newest <= prefs(this).getLong("seen", 0)) return;
            Intent open = new Intent(this, MainActivity.class).setAction(MainActivity.INBOX);
            Notification notice = new Notification.Builder(this, CHANNEL)
                .setContentTitle("Transaksi baru di Guel")
                .setContentText("Ketuk untuk melihat catatan bersama.")
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setSmallIcon(R.drawable.ic_mark).setColor(getColor(R.color.forest))
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(this, ID, open, PendingIntent.FLAG_IMMUTABLE))
                .build();
            getSystemService(NotificationManager.class).notify(ID, notice);
            seen(this, newest);
        }
    }

    @Override public boolean onStartJob(JobParameters params) {
        if (!prefs(this).getBoolean("enabled", false) || !allowed(this)) return false;
        worker = new Thread(() -> {
            try {
                JSONObject config = new JSONObject(text(getAssets().open("ledger.json")));
                long newest = Math.max(latest(config, "transactions"), latest(config, "wallet_transfers"));
                alert(newest);
            } catch (Exception ignored) {
                // Leave the cursor unchanged, including during offline periods.
            } finally {
                if (worker == Thread.currentThread()) jobFinished(params, false);
            }
        }, "guel-notifications");
        worker.start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        Thread previous = worker;
        worker = null;
        if (previous != null) previous.interrupt();
        return false;
    }
}
