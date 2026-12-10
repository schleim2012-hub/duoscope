package android.content.res;
import java.io.*;
/** Test-Stub: nur was RangeStream braucht. */
public class AssetFileDescriptor implements Closeable {
  final RandomAccessFile f; final FileDescriptor fd;
  public AssetFileDescriptor(File file) throws IOException { f = new RandomAccessFile(file, "r"); fd = f.getFD(); }
  public long getStartOffset() { return 0; }
  public FileDescriptor getFileDescriptor() { return fd; }
  public FileInputStream createInputStream() throws IOException { return new FileInputStream(fd); }
  public void close() throws IOException { f.close(); }
}
