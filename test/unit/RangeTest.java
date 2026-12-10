import android.content.res.AssetFileDescriptor;
import java.io.*; import java.nio.*; import java.nio.channels.*; import java.util.*;
/** Prüft die /media/-Bereichsantworten so, wie Android-WebView (Chromium InputStreamReader) sie liest. */
public class RangeTest {
  static class RangeStream extends InputStream {
    final AssetFileDescriptor afd; final FileChannel ch; final long base; long pos, end, prefix;
    InputStream seq; // Fallback für nicht-suchbare Quellen (Pipes)
    RangeStream(AssetFileDescriptor a, long start, long endExcl, long prefixLen) throws IOException {
      afd = a; base = Math.max(0, a.getStartOffset()); pos = start; end = endExcl; prefix = prefixLen;
      FileChannel c = null;
      try { c = new FileInputStream(a.getFileDescriptor()).getChannel(); c.size(); c.read(ByteBuffer.allocate(1), base + start); } catch (Exception e) { c = null; }
      ch = c;
      if (ch == null) { seq = a.createInputStream(); long sk = start; while (sk > 0) { long r = seq.skip(sk); if (r <= 0) break; sk -= r; } }
    }
    @Override public int available() { long t = prefix + Math.max(0, end - pos); return t > Integer.MAX_VALUE ? 0 : (int) t; }
    @Override public long skip(long n) throws IOException {
      if (n <= 0) return 0;
      if (prefix > 0) { long s = Math.min(Math.min(n, prefix), Integer.MAX_VALUE); prefix -= s; return s; }
      long s = Math.min(Math.min(n, end - pos), Integer.MAX_VALUE); if (s <= 0) return 0;
      if (seq != null) s = seq.skip(s);
      pos += s; return s;
    }
    @Override public int read() throws IOException { byte[] b = new byte[1]; int r = read(b, 0, 1); return r < 0 ? -1 : b[0] & 0xff; }
    @Override public int read(byte[] b, int off, int l) throws IOException {
      if (pos >= end) return -1;
      int want = (int) Math.min(l, end - pos);
      int r = seq != null ? seq.read(b, off, want) : ch.read(ByteBuffer.wrap(b, off, want), base + pos);
      if (r <= 0) return -1;
      pos += r; return r;
    }
    @Override public void close() throws IOException { try { if (seq != null) seq.close(); } finally { afd.close(); } }
  }
  // Chromium: VerifyRequestedRange(available) + SkipToRequestedRange(first) + lesen
  static byte[] chromium(InputStream in, long first, long last, boolean suffix) throws IOException {
    int avail = in.available();
    long f = first, l = last;
    if (avail > 0) { if (suffix) { f = Math.max(0, avail - (last + 1)); l = avail - 1; } else { if (l < 0 || l >= avail) l = avail - 1; if (f > l) throw new IOException("416"); } }
    long size = (avail > 0) ? l - f + 1 : -1;
    long skip = suffix ? f : first;
    while (skip > 0) { long s = in.skip(skip); if (s <= 0) throw new IOException("skip failed"); skip -= s; }
    ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int r; long left = size < 0 ? Long.MAX_VALUE : size;
    while (left > 0 && (r = in.read(b, 0, (int) Math.min(b.length, left))) > 0) { bo.write(b, 0, r); left -= r; }
    return bo.toByteArray();
  }
  static byte[] fileBytes(RandomAccessFile f, long a, long b) throws IOException { byte[] x = new byte[(int) (b - a + 1)]; f.seek(a); f.readFully(x); return x; }
  public static void main(String[] args) throws Exception {
    File tf = File.createTempFile("rtest", ".bin"); tf.deleteOnExit();
    Random rnd = new Random(1); byte[] data = new byte[12_000_000]; rnd.nextBytes(data);
    try (FileOutputStream fo = new FileOutputStream(tf)) { fo.write(data); }
    long len = data.length; int ok = 0;
    RandomAccessFile raf = new RandomAccessFile(tf, "r");
    long[][] cases = {{0, -1}, {300000, -1}, {1024000, 2047999}, {len - 100, -1}, {5, 5}, {11_999_000, 11_999_999}};
    for (long[] c : cases) {
      long start = c[0], end = c[1] < 0 ? len - 1 : c[1];
      InputStream in = new RangeStream(new AssetFileDescriptor(tf), start, end + 1, start);
      byte[] got = chromium(in, start, c[1], false);
      if (!Arrays.equals(got, fileBytes(raf, start, end))) throw new AssertionError("range " + start + "-" + c[1]); ok++;
    }
    // Suffix "bytes=-500": kein Vorspann
    InputStream in = new RangeStream(new AssetFileDescriptor(tf), len - 500, len, 0);
    if (!Arrays.equals(chromium(in, -1, 499, true), fileBytes(raf, len - 500, len - 1))) throw new AssertionError("suffix"); ok++;
    // ohne Range (200)
    in = new RangeStream(new AssetFileDescriptor(tf), 0, len, 0);
    if (!Arrays.equals(chromium(in, 0, -1, false), data)) throw new AssertionError("full"); ok++;
    // > 2 GiB (Datei mit Loch): Bereich ab 2,5 GB
    File big = File.createTempFile("rtbig", ".bin"); big.deleteOnExit();
    long bl = 3_000_000_000L;
    try (RandomAccessFile w = new RandomAccessFile(big, "rw")) { w.setLength(bl); w.seek(2_500_000_000L); w.write(data, 0, 1_000_000); }
    in = new RangeStream(new AssetFileDescriptor(big), 2_500_000_000L, 2_500_999_999L + 1, 2_500_000_000L);
    if (in.available() != 0) throw new AssertionError("avail>2G");
    byte[] g = chromium(in, 2_500_000_000L, 2_500_999_999L, false);
    if (!Arrays.equals(Arrays.copyOf(g, 1_000_000), Arrays.copyOf(data, 1_000_000))) throw new AssertionError("big"); ok++;
    // Altes Verhalten zum Vergleich: Body ohne Vorspann wird von Chromium nochmal übersprungen → falsch
    in = new RangeStream(new AssetFileDescriptor(tf), 300000, len, 0);
    boolean oldWrong; try { oldWrong = !Arrays.equals(chromium(in, 300000, -1, false), fileBytes(raf, 300000, len - 1)); } catch (Exception e) { oldWrong = true; }
    if (!oldWrong) throw new AssertionError("Vergleich alt");
    System.out.println("RangeTest OK: " + ok + " Faelle (inkl. >2 GiB); altes Verhalten nachweislich falsch");
  }
}
