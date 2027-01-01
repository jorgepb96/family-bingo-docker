package com.bingofamiliar.tv;

import android.content.Context;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import org.json.JSONObject;

/** Une los móviles con la partida, que corre en la página de la tele. */
class Red implements Server.Bridge {
    private static final int PORT = 8484;
    private static final int LOOK_MS = 5000;
    private final Context context;
    private final WebView web;
    private final String version;
    private volatile Server server;
    private volatile boolean closed;

    Red(Context c, WebView page) {
        context = c.getApplicationContext();
        web = page;
        String v;
        try { v = text(open("version.txt")); } catch (IOException e) { v = "0"; }
        version = v;
        // Abrir el puerto y mirar la red va en su hilo: la imagen no espera
        Thread t = new Thread(new Runnable() { @Override public void run() { watch(); } }, "bingo-red");
        t.setDaemon(true);
        t.start();
    }

    // Si la tele cambia de wifi, el QR cambia con ella
    private void watch() {
        String last = null;
        while (!closed) {
            if (server == null) {
                try { server = new Server(this, PORT); if (waiting) server.ready(); }
                catch (IOException e) { /* puerto ocupado: se vuelve a intentar */ }
                if (closed && server != null) { server.close(); return; }
            }
            String now = waiting ? lanUrl() : null;
            if (now != null && !now.equals(last)) { last = now; run("window.redDireccion&&redDireccion(" + JSONObject.quote(now) + ")"); }
            try { Thread.sleep(last == null ? 200 : LOOK_MS); } catch (InterruptedException e) { return; }
        }
    }
    private volatile boolean waiting;

    void close() { closed = true; Server s = server; if (s != null) s.close(); }

    private static String text(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] b = new byte[256];
            for (int n; (n = in.read(b)) > 0;) all.write(b, 0, n);
            return all.toString("UTF-8").trim();
        } finally { in.close(); }
    }
    private void run(final String js) {
        web.post(new Runnable() { @Override public void run() { if (!closed) web.evaluateJavascript(js, null); } });
    }

    // ---------- de los móviles a la partida ----------
    @Override public InputStream open(String path) throws IOException { return context.getAssets().open("www/" + path); }
    @Override public void opened(int id) { run("redAbre(" + id + ")"); }
    @Override public void heard(int id, String t) { run("redOye(" + id + "," + JSONObject.quote(t) + ")"); }
    @Override public void shut(int id) { run("redCierra(" + id + ")"); }
    @Override public String version() { return version; }

    /** La dirección en el wifi o el cable; nunca la de una VPN, a la que los móviles no llegan. */
    private String lanUrl() {
        Server s = server;
        if (s == null) return "";
        String best = "";
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || !n.getName().matches("(wlan|eth).*")) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress() && (best.isEmpty() || n.getName().startsWith("eth"))) best = a.getHostAddress();
                }
            }
        } catch (IOException | RuntimeException e) { return ""; }
        return best.isEmpty() ? "" : "http://" + best + ":" + s.port();
    }

    // ---------- de la partida a los móviles ----------
    @JavascriptInterface public void lista() { waiting = true; Server s = server; if (s != null) s.ready(); }
    @JavascriptInterface public void envia(int id, String t) { Server s = server; if (s != null) s.send(id, t); }
}
