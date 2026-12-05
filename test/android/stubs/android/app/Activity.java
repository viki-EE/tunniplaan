package android.app;
public class Activity extends android.content.Context { protected void onCreate(android.os.Bundle b){} protected void onResume(){} protected void onPause(){} protected void onDestroy(){}
 protected void onNewIntent(android.content.Intent i){} protected void onSaveInstanceState(android.os.Bundle b){} public void onBackPressed(){} public void finish(){} public android.view.Window getWindow(){return null;}
 public void setContentView(android.view.View v){} public android.content.Intent getIntent(){return null;} public final void runOnUiThread(Runnable r){} public final void requestPermissions(String[] p,int c){}
 public String getPackageName(){return "";} public String getString(int id){return "";} public android.content.SharedPreferences getSharedPreferences(String n,int m){return null;}
 public Object getSystemService(String n){return null;} public android.content.Context getApplicationContext(){return this;} public void startActivity(android.content.Intent i){}
 public android.content.pm.PackageManager getPackageManager(){return null;} public int checkSelfPermission(String p){return 0;} }