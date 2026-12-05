package org.json;
import java.util.*;
public class JSONArray { final List<Object> a; JSONArray(List<Object> a){ this.a = a; }
  public JSONArray(){ this.a = new ArrayList<>(); }
  @SuppressWarnings("unchecked") public JSONArray(String s) throws JSONException { Object o = new JSONObject.P(s).val(); if (!(o instanceof List)) throw new JSONException(); this.a = (List<Object>) o; }
  public int length(){ return a.size(); }
  Object get(int i){ return i < 0 || i >= a.size() ? null : JSONObject.wrap(a.get(i)); }
  public JSONObject optJSONObject(int i){ Object o = get(i); return o instanceof JSONObject ? (JSONObject) o : null; }
  public JSONArray optJSONArray(int i){ Object o = get(i); return o instanceof JSONArray ? (JSONArray) o : null; }
  public String optString(int i){ return optString(i, ""); }
  public String optString(int i, String d){ Object o = get(i); return o == null ? d : String.valueOf(o); }
  public int optInt(int i, int d){ Object o = get(i); return o instanceof Number ? ((Number) o).intValue() : d; }
  public long optLong(int i){ Object o = get(i); return o instanceof Number ? ((Number) o).longValue() : 0L; } }
