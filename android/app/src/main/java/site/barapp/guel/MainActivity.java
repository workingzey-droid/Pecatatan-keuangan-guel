package site.barapp.guel;

import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginCall;
import com.getcapacitor.ServerPath;

public final class MainActivity extends BridgeActivity {
    static final String INBOX = "site.barapp.guel.SHOW_NOTIFICATIONS";
    private View cover;
    LiveWeb live;
    private final Runnable timeout = this::webFailed;
    private boolean booting;
    private BiometricPrompt prompt;
    private PluginCall pending;
    private boolean prompting, unlocked, autoPrompt = true;

    @Override
    protected void onCreate(Bundle state) {
        SplashScreen.installSplashScreen(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        registerPlugin(GuelAndroid.class);
        live = new LiveWeb(this, LiveWeb::fetch);
        live.activate();
        if (live.path() != null) {
            bridgeBuilder.setServerPath(new ServerPath(ServerPath.PathType.BASE_PATH, live.path()));
            booting = true;
        }
        super.onCreate(state);
        if (bridge == null) return;
        cover = getLayoutInflater().inflate(R.layout.lock, findViewById(android.R.id.content), false);
        addContentView(cover, cover.getLayoutParams());
        bridge.getWebView().setVisibility(View.INVISIBLE);
        cover.findViewById(R.id.unlock).setOnClickListener(view -> authenticate());
        prompt = new BiometricPrompt(this, ContextCompat.getMainExecutor(this),
            new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    prompting = false;
                    unlocked = true;
                    watchBoot();
                    cover.setVisibility(View.GONE);
                    bridge.getWebView().setVisibility(View.VISIBLE);
                    if (pending != null) {
                        pending.resolve();
                        pending = null;
                    }
                    bridge.triggerWindowJSEvent("guel:resume");
                }
                @Override public void onAuthenticationError(int code, CharSequence reason) {
                    prompting = false;
                    autoPrompt = false;
                    TextView hint = cover.findViewById(R.id.lock_hint);
                    hint.setText(R.string.lock_error);
                }
            });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (!unlocked) {
                    moveTaskToBack(true);
                    return;
                }
                bridge.getWebView().evaluateJavascript("window.guelBack?.() || false", handled -> {
                    if (!"true".equals(handled)) moveTaskToBack(true);
                });
            }
        });
    }

    void whenUnlocked(PluginCall call) {
        if (unlocked) call.resolve();
        else pending = call;
    }

    private void watchBoot() {
        cover.removeCallbacks(timeout);
        if (booting && unlocked) {
            live.beginBoot();
            cover.postDelayed(timeout, 15000);
        }
    }

    private void switchWeb() {
        booting = live.path() != null;
        watchBoot();
        if (booting) bridge.setServerBasePath(live.path());
        else bridge.setServerAssetPath("public");
    }

    void applyWeb(PluginCall call) {
        if (!unlocked || booting || !live.activate()) {
            call.reject("Pembaruan belum siap.");
            return;
        }
        call.resolve();
        switchWeb();
    }

    void webReady() {
        booting = false;
        cover.removeCallbacks(timeout);
        if (live.testing()) {
            live.confirm();
            Toast.makeText(this, R.string.web_updated, Toast.LENGTH_SHORT).show();
        }
    }

    void webFailed() {
        if (live.rollback()) {
            Toast.makeText(this, R.string.web_recovered, Toast.LENGTH_LONG).show();
            switchWeb();
        }
    }

    @Override public void onDestroy() {
        if (cover != null) cover.removeCallbacks(timeout);
        super.onDestroy();
    }

    private void authenticate() {
        if (unlocked || prompting) return;
        if (!getSystemService(KeyguardManager.class).isDeviceSecure()) {
            TextView hint = cover.findViewById(R.id.lock_hint);
            hint.setText(R.string.lock_setup);
            if (!autoPrompt) startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS));
            autoPrompt = false;
            return;
        }
        prompting = true;
        autoPrompt = false;
        prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
            .setTitle(getString(R.string.unlock))
            .setSubtitle(getString(R.string.unlock_subtitle))
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
            .build());
    }

    @Override public void onResume() {
        super.onResume();
        if (cover != null && autoPrompt) authenticate();
    }

    @Override public void onStop() {
        if (cover != null && !prompting) {
            autoPrompt = true;
            unlocked = false;
            cover.removeCallbacks(timeout);
            cover.setVisibility(View.VISIBLE);
            bridge.getWebView().setVisibility(View.INVISIBLE);
        }
        super.onStop();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (bridge != null && unlocked) bridge.triggerWindowJSEvent("guel:resume");
    }
}
