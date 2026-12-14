package site.barapp.guel;

import static org.junit.Assert.*;
import android.content.Context;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class LiveWebTest {
    private Context context;
    private final Map<String, byte[]> files = new HashMap<>();
    private boolean truncated, corrupt, offline;
    private int downloads;
    private LiveWeb live;

    private byte[] asset(String file) throws IOException {
        try (InputStream in = context.getAssets().open("public/" + file)) {
            return in.readAllBytes();
        }
    }

    private void put(String name, String value) { files.put(name, value.getBytes(StandardCharsets.UTF_8)); }

    private byte[] github(String url, int limit) throws IOException {
        if (offline) throw new IOException("offline");
        if (url.startsWith("https://api.github.com/")) {
            assertTrue(url.endsWith("/Pecatatan-keuangan-guel/git/trees/main?recursive=1"));
            try {
                JSONArray tree = new JSONArray();
                for (var file : files.entrySet()) {
                    tree.put(new JSONObject().put("path", file.getKey()).put("type", "blob").put("mode", "100644")
                        .put("size", file.getValue().length).put("sha", LiveWeb.blob(file.getValue())));
                }
                return new JSONObject().put("truncated", truncated).put("tree", tree)
                    .toString().getBytes(StandardCharsets.UTF_8);
            } catch (Exception e) { throw new IOException(e); }
        }
        String prefix = "https://raw.githubusercontent.com/workingzey-droid/Pecatatan-keuangan-guel/main/";
        assertTrue(url.startsWith(prefix));
        downloads++;
        String name = url.substring(prefix.length(), url.indexOf("?blob="));
        return corrupt ? new byte[]{1, 2} : files.get(name);
    }

    @Before public void setup() throws Exception {
        context = RuntimeEnvironment.getApplication();
        for (String file : new String[]{"style.css", "app.js", "studio.js", "finance.js",
                "notifications.js", "assets/lucide.svg", "icon.svg"}) files.put(file, asset(file));
        files.put("index.html", asset("page.txt"));
        files.put("android/live.json", asset("live.json"));
        put("android/web/unlock.js", "ignore changes to native code");
        put("assets/../unlock.js", "not an asset");
        put("android.js", "reserved name");
        live = new LiveWeb(context, this::github);
    }

    @Test public void unchangedAssetsNeedNoDownloadsAndOfflineDoesNotReplaceThem() throws Exception {
        assertEquals("current", live.check());
        assertEquals(0, downloads);
        offline = true;
        assertThrows(IOException.class, live::check);
        assertFalse(live.activate());
        assertNull(live.path());
    }

    @Test public void onlyCorrectChangedBytesBecomeActiveAfterSuccessfulBoot() throws Exception {
        put("style.css", "body { color: blue }");
        corrupt = true;
        assertThrows(IOException.class, live::check);
        assertFalse(live.activate());
        corrupt = false;
        downloads = 0;
        assertEquals("ready", live.check());
        assertEquals(1, downloads);
        assertNull(live.path());
        assertTrue(live.activate());
        Path dir = Path.of(live.path());
        assertArrayEquals(files.get("style.css"), Files.readAllBytes(dir.resolve("style.css")));
        assertArrayEquals(asset("unlock.js"), Files.readAllBytes(dir.resolve("unlock.js")));
        assertArrayEquals(asset("android.js"), Files.readAllBytes(dir.resolve("android.js")));
        assertArrayEquals(asset("page.txt"), Files.readAllBytes(dir.resolve("page.txt")));
        live.confirm();
        LiveWeb reopened = new LiveWeb(context, this::github);
        assertEquals(live.path(), reopened.path());
        assertEquals("current", reopened.check());
        put("studio.js", "throw Error()");
        assertEquals("ready", reopened.check());
        assertTrue(reopened.activate());
        assertNotEquals(live.path(), reopened.path());
        assertTrue(reopened.rollback());
        assertEquals(live.path(), reopened.path());
        assertEquals("rollback", reopened.check());
    }

    @Test public void interruptedTrialFallsBackWithoutLooping() throws Exception {
        put("app.js", "broken");
        assertEquals("ready", live.check());
        LiveWeb restart = new LiveWeb(context, this::github);
        assertTrue(restart.activate());
        assertTrue(restart.testing());
        // Backing out before unlocking must keep the downloaded update.
        LiveWeb unlocked = new LiveWeb(context, this::github);
        assertTrue(unlocked.activate());
        unlocked.beginBoot();
        LiveWeb afterCrash = new LiveWeb(context, this::github);
        assertFalse(afterCrash.activate());
        assertNull(afterCrash.path());
        assertEquals("rollback", afterCrash.check());
        put("app.js", "fixed");
        assertEquals("ready", afterCrash.check());
    }

    @Test public void incompleteOrNewerNativeReleaseCannotReplaceTheShell() throws Exception {
        truncated = true;
        assertThrows(IOException.class, live::check);
        truncated = false;
        put("android/live.json", "{\"format\":1,\"minVersionCode\":99999}");
        assertEquals("apk", live.check());
        files.remove("studio.js");
        assertThrows(IOException.class, live::check);
        assertFalse(live.activate());
        assertNull(live.path());
    }
}
