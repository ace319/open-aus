import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;

// The JDK image and FAA Jumpstart kit are both pinned. No third-party image build.
class Start {
 public static void main(String[] args)throws Exception {
   var conn=URI.create("https://raw.githubusercontent.com/L3Harris/swim-jumpstart/1c28d01303da5fb4770df6f94022485c3152d9c7/jumpstart-java-latest.zip").toURL().openConnection();
   conn.setConnectTimeout(15000);conn.setReadTimeout(30000);
   byte[] zip=conn.getInputStream().readNBytes(11000000);
   if(!HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(zip)).equals("04dd8389a58324b0daeaa4bedad98cc95b26ec50b3b5f33ba0c887444e6c73c9"))throw new IOException();
   try(var z=new ZipInputStream(new ByteArrayInputStream(zip))){
     for(ZipEntry e;(e=z.getNextEntry())!=null;)if(e.getName().equals("lib/jumpstart-jar-with-dependencies.jar")){Files.copy(z,Path.of("kit.jar"));break;}
   }
 }
}
