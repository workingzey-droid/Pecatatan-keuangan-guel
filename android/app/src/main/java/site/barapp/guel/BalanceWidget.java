package site.barapp.guel;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

public final class BalanceWidget extends AppWidgetProvider {
    private static final DateTimeFormatter STAMP =
        DateTimeFormatter.ofPattern("d MMM, HH.mm", Locale.forLanguageTag("id-ID"));

    static void update(Context context, String amount, Boolean visible) {
        SharedPreferences prefs = context.getSharedPreferences("widget", Context.MODE_PRIVATE);
        boolean show = visible != null ? visible : prefs.getBoolean("visible", false);
        if (!show && visible == null) return;
        SharedPreferences.Editor edit = prefs.edit().putBoolean("visible", show);
        if (!show) edit.remove("amount").remove("stamp");
        else if (amount != null && !amount.trim().isEmpty()) {
            edit.putString("amount", amount).putString("stamp", STAMP.format(LocalDateTime.now()));
        }
        edit.apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        new BalanceWidget().onUpdate(context, manager,
            manager.getAppWidgetIds(new ComponentName(context, BalanceWidget.class)));
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        SharedPreferences prefs = context.getSharedPreferences("widget", Context.MODE_PRIVATE);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        String value = prefs.getBoolean("visible", false) ? prefs.getString("amount", null) : null;
        views.setTextViewText(R.id.value, value == null ? context.getString(R.string.widget_hidden) : value);
        views.setTextViewText(R.id.hint, value == null ? context.getString(R.string.widget_open)
            : context.getString(R.string.widget_time, prefs.getString("stamp", "")));
        views.setOnClickPendingIntent(R.id.widget, PendingIntent.getActivity(context, 0,
            new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        if (ids.length > 0) manager.updateAppWidget(ids, views);
    }
}
