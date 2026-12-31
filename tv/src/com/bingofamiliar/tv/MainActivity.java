package com.bingofamiliar.tv;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;

/** El bingo entero dentro de la tele: no usa la red. */
public class MainActivity extends Activity {
    // Dominio reservado por Android para páginas de la propia app: nunca sale a internet
    private static final String HOME = "appassets.androidplatform.net";
    private WebView web;
    private Voice voice;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(8, 38, 42));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        voice = new Voice(web);
        web.addJavascriptInterface(voice, "BingoVoz");
        web.addJavascriptInterface(new Exit(), "BingoApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String p = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
                try { if (HOME.equals(u.getHost())) return new WebResourceResponse(type(p), "utf-8", getAssets().open("www" + p)); }
                catch (IOException e) { /* no existe */ }
                return new WebResourceResponse("text/plain", "utf-8", 404, "No encontrado", null, new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !HOME.equals(Uri.parse(url).getHost()); }
        });
        setContentView(web);
        web.loadUrl("https://" + HOME + "/");
        web.requestFocus();
    }

    private class Exit {
        @JavascriptInterface public void salir() {
            runOnUiThread(new Runnable() { @Override public void run() { finish(); } });
        }
    }

    private static String type(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return p.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
    }

    // Atrás cierra la ventana abierta o para la partida; con la partida parada, sale
    @Override public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK) { e.startTracking(); return true; }
        return super.onKeyDown(code, e);
    }
    @Override public boolean onKeyUp(int code, KeyEvent e) {
        if (code != KeyEvent.KEYCODE_BACK) return super.onKeyUp(code, e);
        if (e.isCanceled()) return true;
        web.evaluateJavascript("!!(window.bingoAtras&&bingoAtras())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String used) { if (!"true".equals(used)) finish(); }
        });
        return true;
    }

    @Override public void onWindowFocusChanged(boolean on) {
        super.onWindowFocusChanged(on);
        if (on) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    // Al salir a otra app la partida se queda en pausa, para no perder bolas
    @Override protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.bingoFuera&&bingoFuera()", null);
        voice.stop();
        web.onPause();
    }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { voice.close(); web.destroy(); super.onDestroy(); }
}
