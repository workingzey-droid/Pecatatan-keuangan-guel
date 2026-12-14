package site.barapp.guel;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The HTTPS GitHub tree for the one trusted branch is the release manifest.
 * Check Git object IDs before publishing a complete private directory. Nothing
 * in the tree can choose a network origin, a native file or an install path.
 */
final class LiveWeb {
    private static final String REPO = "workingzey-droid/Pecatatan-keuangan-guel";
    private static final String TREE = "https://api.github.com/repos/" + REPO + "/git/trees/main?recursive=1";
    private static final String RAW = "https://raw.githubusercontent.com/" + REPO + "/main/";
    private static final int MAX_FILE = 3 * 1024 * 1024;
    private static final AtomicBoolean downloading = new AtomicBoolean();
    private static final String[] REQUIRED = {"index.html", "android/live.json", "style.css",
        "app.js", "studio.js", "notifications.js", "finance.js", "icon.svg", "assets/lucide.svg"};
    private final Context context;
    private final SharedPreferences state;
    private final File root;
    private final Source source;
    private volatile int slot;
    private volatile boolean trial;

    interface Source { byte[] get(String url, int limit) throws IOException; }

    LiveWeb(Context context, Source source) {
        this.context = context.getApplicationContext();
        this.source = source;
        root = new File(context.getNoBackupFilesDir(), "live");
        state = context.getSharedPreferences("live-web", Context.MODE_PRIVATE);
        if (state.getInt("apk", 0) != BuildConfig.VERSION_CODE) {
            state.edit().clear().putInt("apk", BuildConfig.VERSION_CODE).apply();
        }
        slot = state.getInt("stable", 0);
    }

    // Slot zero is the read-only APK. One slot stays known-good during a trial.
    private File directory(int index) { return new File(root, "web-" + index); }
    String path() { return slot == 0 ? null : directory(slot).getAbsolutePath(); }
    boolean testing() { return trial; }

    boolean activate() {
        int next = state.getInt("next", 0);
        if (next == 0 || trial) return false;
        trial = true;
        slot = next;
        return true;
    }

    // Cancelling the lock screen is not a failed update. Only arm the
    // crash guard once an unlocked WebView is actually about to load.
    void beginBoot() {
        if (trial) state.edit().remove("next").putString("rejected", state.getString("candidate", "")).apply();
    }

    void confirm() {
        if (!trial) return;
        state.edit().putInt("stable", slot).remove("next").remove("rejected").apply();
        trial = false;
    }

    boolean rollback() {
        if (slot == 0) return false;
        if (trial) beginBoot();
        else state.edit().remove("stable").putString("rejected", state.getString("candidate", "")).apply();
        slot = trial ? state.getInt("stable", 0) : 0;
        trial = false;
        return true;
    }

    static byte[] fetch(String url, int limit) throws IOException {
        HttpsURLConnection request = (HttpsURLConnection) new URL(url).openConnection();
        request.setRequestProperty("User-Agent", "Guel-Android/" + BuildConfig.VERSION_NAME);
        request.setInstanceFollowRedirects(false);
        request.setUseCaches(false);
        request.setConnectTimeout(10000);
        request.setReadTimeout(15000);
        try {
            if (request.getResponseCode() != 200) throw new IOException("GitHub unavailable");
            return read(request.getInputStream(), limit);
        } finally {
            request.disconnect();
        }
    }

    private static byte[] read(InputStream input, int limit) throws IOException {
        try (input; ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            for (int count; (count = input.read(buffer)) >= 0;) {
                if (bytes.size() + count > limit) throw new IOException("File too large");
                bytes.write(buffer, 0, count);
            }
            return bytes.toByteArray();
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder result = new StringBuilder();
        for (byte b : bytes) result.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        return result.toString();
    }

    // SHA-1 here is Git's blob format. Authenticity comes from the HTTPS API,
    // not from a hash supplied alongside the downloaded raw file.
    static String blob(byte[] data) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-1");
        hash.update(("blob " + data.length + "\0").getBytes(StandardCharsets.US_ASCII));
        return hex(hash.digest(data));
    }

    private static String target(String name) {
        if (name.equals("index.html")) return "page.txt";
        if (name.equals("android/live.json")) return "live.json";
        if (name.equals("icon.svg")) return name;
        if (name.matches("(?:android|unlock)\\.(?:css|js)")) return null;
        if (name.matches("[a-zA-Z0-9_-]+\\.(?:js|css)") ||
            name.matches("assets/(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\\.(?:svg|webp|png|jpe?g|woff2|avif|txt)")) return name;
        return null;
    }

    private Map<String, String> manifest() throws Exception {
        JSONObject response = new JSONObject(new String(source.get(TREE, 1024 * 1024), StandardCharsets.UTF_8));
        if (response.getBoolean("truncated")) throw new IOException("Incomplete tree");
        JSONArray tree = response.getJSONArray("tree");
        Map<String, String> files = new TreeMap<>();
        long total = 0;
        for (int i = 0; i < tree.length(); i++) {
            JSONObject entry = tree.getJSONObject(i);
            String name = entry.getString("path");
            if (target(name) == null) continue;
            String sha = entry.getString("sha");
            long size = entry.getLong("size");
            if (!"blob".equals(entry.getString("type")) || !"100644".equals(entry.getString("mode")) ||
                !sha.matches("[0-9a-f]{40}") || size < 1 || size > MAX_FILE ||
                (total += size) > 12 * 1024 * 1024 || files.size() >= 128 || files.put(name, sha) != null) {
                throw new IOException("Invalid tree");
            }
        }
        if (!files.keySet().containsAll(Arrays.asList(REQUIRED))) throw new IOException("Missing web files");
        return files;
    }

    private byte[] local(String path) throws IOException {
        return read(slot == 0 ? context.getAssets().open("public/" + path)
            : Files.newInputStream(new File(directory(slot), path).toPath()), MAX_FILE);
    }

    private byte[] changed(String name, String sha) throws Exception {
        byte[] bytes = source.get(RAW + name + "?blob=" + sha, MAX_FILE);
        if (!sha.equals(blob(bytes))) throw new IOException("Mismatched update");
        return bytes;
    }

    private static void clear(File folder) throws IOException {
        File[] children = folder.listFiles();
        if (children != null) for (File child : children) clear(child);
        Files.deleteIfExists(folder.toPath());
    }

    private static void save(File dir, String name, byte[] data) throws IOException {
        File file = new File(dir, name);
        Files.createDirectories(file.getParentFile().toPath());
        Files.write(file.toPath(), data);
    }

    String check() throws Exception {
        if (trial || !downloading.compareAndSet(false, true)) return "busy";
        try {
            if (state.getInt("next", 0) != 0) return "ready";
            Map<String, String> files = manifest();
            String id = hex(MessageDigest.getInstance("SHA-256").digest(files.toString().getBytes(StandardCharsets.UTF_8)));
            if (id.equals(state.getString("rejected", ""))) return "rollback";
            String config = "android/live.json";
            byte[] policy = local("live.json");
            if (!files.get(config).equals(blob(policy))) policy = changed(config, files.get(config));
            JSONObject spec = new JSONObject(new String(policy, StandardCharsets.UTF_8));
            if (spec.getInt("format") != 1 || spec.getInt("minVersionCode") > BuildConfig.VERSION_CODE) return "apk";

            // Reuse only byte-identical files. No downloads or disk writes on a no-op merge.
            boolean same = true;
            for (Map.Entry<String, String> file : files.entrySet()) {
                try {
                    if (file.getValue().equals(blob(local(target(file.getKey()))))) continue;
                } catch (IOException missing) { /* New file */ }
                same = false;
                break;
            }
            if (same) return "current";
            int next = slot == 1 ? 2 : 1;
            File dir = directory(next);
            clear(dir);
            for (Map.Entry<String, String> file : files.entrySet()) {
                String name = file.getKey(), path = target(name);
                byte[] bytes = null;
                try { bytes = name.equals(config) ? policy : local(path); }
                catch (IOException missing) { /* Fetch below */ }
                if (bytes == null || !file.getValue().equals(blob(bytes))) bytes = changed(name, file.getValue());
                save(dir, path, bytes);
            }
            // Always take the bootstrap and trusted libraries from the installed APK.
            for (String fixed : new String[]{"index.html", "unlock.js", "android.js", "android.css",
                    "vendor/supabase.js", "vendor/591.supabase.js"}) {
                save(dir, fixed, read(context.getAssets().open("public/" + fixed), MAX_FILE));
            }
            state.edit().putString("candidate", id).putInt("next", next).apply();
            return "ready";
        } finally {
            downloading.set(false);
        }
    }
}
