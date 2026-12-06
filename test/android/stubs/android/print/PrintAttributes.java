package android.print;
public final class PrintAttributes {
 public static final class MediaSize { public static final MediaSize ISO_A4 = new MediaSize(); public MediaSize asLandscape(){return this;} public MediaSize asPortrait(){return this;} }
 public static final class Builder { public Builder setMediaSize(MediaSize m){return this;} public PrintAttributes build(){return new PrintAttributes();} } }
