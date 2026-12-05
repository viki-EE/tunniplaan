package android.app;
public class Notification { public static abstract class Style {} public static class BigTextStyle extends Style { public BigTextStyle(){} public BigTextStyle bigText(CharSequence t){return this;} }
 public static class Builder { public Builder(android.content.Context c, String ch){} public Builder(android.content.Context c){}
 public Builder setSmallIcon(int i){return this;} public Builder setContentTitle(CharSequence t){return this;} public Builder setContentText(CharSequence t){return this;}
 public Builder setWhen(long w){return this;} public Builder setShowWhen(boolean b){return this;} public Builder setAutoCancel(boolean b){return this;} public Builder setColor(int c){return this;}
 public Builder setStyle(Style s){return this;}
 public Builder setContentIntent(PendingIntent p){return this;} public Notification build(){return null;} } }
