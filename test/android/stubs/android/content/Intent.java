package android.content;
import android.net.Uri;
public class Intent { public static final int FLAG_ACTIVITY_NEW_TASK=1, FLAG_ACTIVITY_SINGLE_TOP=2; public static final String EXTRA_INTENT="android.intent.extra.INTENT", ACTION_VIEW="v", ACTION_SEND="s", EXTRA_SUBJECT="a", EXTRA_TEXT="b", EXTRA_STREAM="c"; public static final int FLAG_GRANT_READ_URI_PERMISSION=4;
 public Intent(Context c, Class<?> k){} public Intent(String a, Uri u){} public Intent(String a){}
 public Intent setAction(String a){return this;} public Intent setData(Uri u){return this;} public Intent addFlags(int f){flags|=f;return this;} public Intent setType(String t){return this;}
 public java.util.Map<String,Object> extras = new java.util.HashMap<>(); public int flags;
 public Intent putExtra(String k,String v){extras.put(k,v);return this;} public Intent putExtra(String k,int v){extras.put(k,v);return this;} public Intent putExtra(String k,Intent v){extras.put(k,v);return this;}
 public int getIntExtra(String k,int d){Object o=extras.get(k);return o==null?d:(Integer)o;} @SuppressWarnings("unchecked") public <T> T getParcelableExtra(String k){return (T)extras.get(k);} public Intent putExtra(String k,Uri v){return this;} public void setClipData(ClipData c){} public Uri getData(){return null;} public static Intent createChooser(Intent i, CharSequence t){return i;} }