package android.app;
public final class PendingIntent { public static final int FLAG_IMMUTABLE=1, FLAG_UPDATE_CURRENT=2, FLAG_MUTABLE=4;
 public static PendingIntent getActivity(android.content.Context c,int r,android.content.Intent i,int f){return new PendingIntent();} public static PendingIntent getBroadcast(android.content.Context c,int r,android.content.Intent i,int f){return new PendingIntent();}
 public android.content.IntentSender getIntentSender(){return new android.content.IntentSender();} }
