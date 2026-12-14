package site.barapp.guel;

import static org.junit.Assert.*;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.view.View;
import android.view.WindowManager;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowWebView;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class GuelTest {
    @Test public void entryIsLockedAndNativePluginIsRegistered() {
        // Robolectric has no installed system WebView package.
        PackageInfo provider = new PackageInfo();
        provider.packageName = "com.google.android.webview";
        provider.versionName = "140.0.0.0";
        ShadowWebView.setCurrentWebViewPackage(provider);
        try (var controller = Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity app = controller.get();
            assertNotNull(app.getBridge());
            assertNotNull(app.getBridge().getPlugin("GuelAndroid"));
            assertEquals(View.VISIBLE, app.findViewById(R.id.unlock).getVisibility());
            assertEquals(View.INVISIBLE, app.getBridge().getWebView().getVisibility());
            assertNotEquals(0, app.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE);
        }
    }

    @Test public void widgetIsPrivateByDefaultAndClearsTheCachedAmount() {
        Context context = RuntimeEnvironment.getApplication();
        SharedPreferences prefs = context.getSharedPreferences("widget", Context.MODE_PRIVATE);
        BalanceWidget.update(context, "Rp 1.000", null);
        assertFalse(prefs.contains("amount"));
        BalanceWidget.update(context, "Rp 1.000", true);
        assertEquals("Rp 1.000", prefs.getString("amount", ""));
        BalanceWidget.update(context, null, false);
        assertFalse(prefs.contains("amount"));
        assertFalse(prefs.contains("stamp"));
    }

    @Test public void scheduledNotificationsAreOptInAndCancellable() {
        Context context = RuntimeEnvironment.getApplication();
        assertFalse(TransactionJob.enabled(context));
        assertTrue(TransactionJob.configure(context, true));
        assertTrue(TransactionJob.enabled(context));
        JobInfo job = context.getSystemService(JobScheduler.class).getAllPendingJobs().get(0);
        assertEquals(TimeUnit.MINUTES.toMillis(15), job.getIntervalMillis());
        assertEquals(JobInfo.NETWORK_TYPE_ANY, job.getNetworkType());
        SharedPreferences prefs = context.getSharedPreferences("notifications", Context.MODE_PRIVATE);
        long first = prefs.getLong("seen", 0);
        TransactionJob.seen(context, first + 50);
        TransactionJob.seen(context, first - 50);
        assertEquals(first + 50, prefs.getLong("seen", 0));
        TransactionJob.configure(context, false);
        assertFalse(TransactionJob.enabled(context));
        assertFalse(prefs.contains("seen"));
    }
}
