package com.bingofamiliar.tv;

import java.io.*;
import java.net.URLDecoder;
import java.net.URLEncoder;

/** Hace de Android en las pruebas: une el servidor de la app con la página de la tele por la entrada y salida estándar. */
public class Banco implements Server.Bridge {
    static synchronized void say(String op, int id, String t) {
        try { System.out.println(op + " " + id + " " + URLEncoder.encode(t, "UTF-8")); } catch (IOException e) { throw new RuntimeException(e); }
    }
    public InputStream open(String p) throws IOException { return new FileInputStream("/www/" + p); }
    public void opened(int id) { say("redAbre", id, ""); }
    public void heard(int id, String t) { say("redOye", id, t); }
    public void shut(int id) { say("redCierra", id, ""); }
    public String version() { return "prueba"; }
    public static void main(String[] a) throws Exception {
        Server server = new Server(new Banco(), 8484);
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        for (String l; (l = in.readLine()) != null;) {
            String[] p = l.split(" ", 3);
            if (p[0].equals("lista")) server.ready();
            else server.send(Integer.parseInt(p[1]), URLDecoder.decode(p[2], "UTF-8"));
        }
        server.close();
    }
}
