package site.barapp.guel;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "GuelAndroid", permissions = {
    @Permission(alias = "alerts", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public final class GuelAndroid extends Plugin {
    @PluginMethod public void whenUnlocked(PluginCall call) {
        getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).whenUnlocked(call));
    }

    @PluginMethod public void webReady(PluginCall call) {
        MainActivity app = (MainActivity) getActivity();
        app.runOnUiThread(() -> {
            app.webReady();
            call.resolve();
        });
    }

    @PluginMethod public void webFailed(PluginCall call) {
        MainActivity app = (MainActivity) getActivity();
        app.runOnUiThread(() -> {
            call.resolve();
            app.webFailed();
        });
    }

    @PluginMethod public void checkWeb(PluginCall call) {
        LiveWeb live = ((MainActivity) getActivity()).live;
        // Capacitor serializes plugin calls. Keep the network off that queue so
        // unlock, the widget and export remain available on slow connections.
        new Thread(() -> {
            try {
                call.resolve(new JSObject().put("status", live.check()));
            } catch (Exception unavailable) {
                call.reject("Pembaruan belum bisa diperiksa.");
            }
        }, "guel-live").start();
    }

    @PluginMethod public void applyWeb(PluginCall call) {
        MainActivity app = (MainActivity) getActivity();
        app.runOnUiThread(() -> app.applyWeb(call));
    }

    @PluginMethod public void settings(PluginCall call) {
        Context context = getContext();
        boolean visible = context.getSharedPreferences("widget", Context.MODE_PRIVATE).getBoolean("visible", false);
        boolean enabled = TransactionJob.enabled(context) && TransactionJob.allowed(context);
        call.resolve(new JSObject().put("visible", visible).put("alerts", enabled));
    }

    @PluginMethod public void openInbox(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            Intent launch = getActivity().getIntent();
            boolean open = MainActivity.INBOX.equals(launch.getAction());
            if (open) launch.setAction(Intent.ACTION_MAIN);
            call.resolve(new JSObject().put("open", open));
        });
    }

    @PluginMethod public void snapshot(PluginCall call) {
        BalanceWidget.update(getContext(), call.getString("balance"), call.getBoolean("visible"));
        long newest = call.getLong("newest", 0L);
        if (newest > 0) TransactionJob.seen(getContext(), newest);
        call.resolve();
    }

    @PluginMethod public void setAlerts(PluginCall call) {
        if (!call.getBoolean("enabled", false)) {
            TransactionJob.configure(getContext(), false);
            call.resolve();
        } else if (Build.VERSION.SDK_INT >= 33 && getPermissionState("alerts") != PermissionState.GRANTED) {
            requestPermissionForAlias("alerts", call, "allowAlerts");
        } else allowAlerts(call);
    }

    @PermissionCallback private void allowAlerts(PluginCall call) {
        if (TransactionJob.configure(getContext(), true)) call.resolve();
        else call.reject("Periksa izin notifikasi Guel di pengaturan HP.");
    }

    @PluginMethod public void saveCsv(PluginCall call) {
        String month = call.getString("month", "");
        if (!month.matches("[0-9]{4}-[0-9]{2}") || call.getString("csv") == null) {
            call.reject("Laporan tidak lengkap.");
            return;
        }
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("text/csv")
            .putExtra(Intent.EXTRA_TITLE, "Guel-" + month + ".csv");
        startActivityForResult(call, create, "writeCsv");
    }

    @ActivityCallback private void writeCsv(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
                if (out == null) throw new java.io.IOException();
                out.write(call.getString("csv").getBytes(StandardCharsets.UTF_8));
            } catch (Exception ex) {
                call.reject("Gagal menyimpan laporan.");
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }
}
