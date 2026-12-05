package org.json;
import java.util.*;
public class JSONObject {
  final Map<String,Object> m;
  public JSONObject(){ m = new HashMap<>(); }
  JSONObject(Map<String,Object> m){ this.m = m; }
  public JSONObject(String s) throws JSONException { Object o = new P(s).val(); if (!(o instanceof Map)) throw new JSONException(); m = (Map<String,Object>) o; }
  static Object wrap(Object o){ return o instanceof Map ? new JSONObject((Map<String,Object>) o) : o instanceof List ? new JSONArray((List<Object>) o) : o; }
  public String optString(String k, String d){ Object o = m.get(k); return o == null ? d : String.valueOf(o); }
  public String optString(String k){ return optString(k, ""); }
  public boolean has(String k){ return m.containsKey(k); }
  public int optInt(String k){ return optInt(k, 0); }
  public boolean optBoolean(String k){ return optBoolean(k, false); }
  public boolean optBoolean(String k, boolean d){ Object o = m.get(k); return o instanceof Boolean ? (Boolean) o : d; }
  public int optInt(String k, int d){ Object o = m.get(k); return o instanceof Number ? ((Number) o).intValue() : d; }
  public long optLong(String k){ Object o = m.get(k); return o instanceof Number ? ((Number) o).longValue() : 0; }
  public JSONObject optJSONObject(String k){ Object o = wrap(m.get(k)); return o instanceof JSONObject ? (JSONObject) o : null; }
  public JSONArray optJSONArray(String k){ Object o = wrap(m.get(k)); return o instanceof JSONArray ? (JSONArray) o : null; }
  static final class P { final String s; int i; P(String s){ this.s = s; }
    void ws(){ while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }
    Object val(){ ws(); char c = s.charAt(i);
      if (c == '{') { i++; Map<String,Object> o = new HashMap<>(); ws(); if (s.charAt(i) == '}') { i++; return o; } for (;;) { ws(); String k = str(); ws(); i++; o.put(k, val()); ws(); if (s.charAt(i++) == '}') return o; } }
      if (c == '[') { i++; List<Object> a = new ArrayList<>(); ws(); if (s.charAt(i) == ']') { i++; return a; } for (;;) { a.add(val()); ws(); if (s.charAt(i++) == ']') return a; } }
      if (c == '"') return str();
      if (s.startsWith("true", i)) { i += 4; return true; } if (s.startsWith("false", i)) { i += 5; return false; } if (s.startsWith("null", i)) { i += 4; return null; }
      int j = i; while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++; return Double.parseDouble(s.substring(j, i)); }
    String str(){ StringBuilder b = new StringBuilder(); i++; for (;;) { char c = s.charAt(i++); if (c == '"') return b.toString();
      if (c == '\\') { char e = s.charAt(i++); if (e == 'u') { b.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; } else b.append(e == 'n' ? '\n' : e == 't' ? '\t' : e); } else b.append(c); } } }
}
