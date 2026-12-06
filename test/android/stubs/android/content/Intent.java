package android.content;
import android.net.Uri;
public class Intent { public static final int FLAG_ACTIVITY_NEW_TASK=1, FLAG_ACTIVITY_SINGLE_TOP=2; public static final String ACTION_VIEW="v", ACTION_SEND="s", EXTRA_SUBJECT="a", EXTRA_TEXT="b", EXTRA_STREAM="c"; public static final int FLAG_GRANT_READ_URI_PERMISSION=4;
 public Intent(Context c, Class<?> k){} public Intent(String a, Uri u){} public Intent(String a){}
 public Intent setAction(String a){return this;} public Intent setData(Uri u){return this;} public Intent addFlags(int f){return this;} public Intent setType(String t){return this;}
 public Intent putExtra(String k,String v){return this;} public Intent putExtra(String k,Uri v){return this;} public void setClipData(ClipData c){} public Uri getData(){return null;} public static Intent createChooser(Intent i, CharSequence t){return i;} }