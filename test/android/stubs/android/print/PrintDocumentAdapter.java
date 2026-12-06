package android.print;
public abstract class PrintDocumentAdapter {
 public static abstract class LayoutResultCallback { } public static abstract class WriteResultCallback { }
 public void onStart(){} public void onFinish(){}
 public abstract void onLayout(PrintAttributes o, PrintAttributes n, android.os.CancellationSignal c, LayoutResultCallback cb, android.os.Bundle extras);
 public abstract void onWrite(PageRange[] pages, android.os.ParcelFileDescriptor dest, android.os.CancellationSignal c, WriteResultCallback cb); }
