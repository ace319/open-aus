import javax.swing.*;
import java.nio.file.*;
import java.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

// Run from the repository root. Only the fixed monitor receives these secrets.
class Enroll {
 static String enc(String s){return Base64.getEncoder().encodeToString(s.getBytes(StandardCharsets.UTF_8));}
 public static void main(String[] args)throws Exception{
   String account=System.getenv("CLOUDFLARE_ACCOUNT_ID");
   if(account==null||!account.equals(Files.readString(Path.of(".wrangler/observer-account")).trim()))throw new IOException("Check account");
   var info=Files.readAllLines(Path.of(".wrangler/observer-queues"));
   if(info.size()!=3||!info.get(1).contains(".STDDS.")||!info.get(2).contains(".TFDM."))throw new IOException("Check subscriptions");
   var key=new JPasswordField(40);var a=new JPasswordField(40);var b=new JPasswordField(40);
   var pane=new JOptionPane(new Object[]{"Save as encrypted secrets for open-aus-observer in Ace's Cloudflare account.",
    "Use SWIFT subscription connection passwords only. Leave both FAA fields blank to skip FAA.",
    "FlyItalyADSB API key",key,"STDDS / TAIS connection password",a,"TFDM connection password",b},
    JOptionPane.PLAIN_MESSAGE,JOptionPane.OK_CANCEL_OPTION);
   var dialog=pane.createDialog(null,"Open AUS | Continuous feed monitor");
   dialog.setAlwaysOnTop(true);dialog.setVisible(true);dialog.dispose();
   if(!Integer.valueOf(0).equals(pane.getValue()))System.exit(2);
   var values=new ArrayList<String>();
   String api=new String(key.getPassword()).trim();
   if(!api.isEmpty())values.add("\"FLYITALY_B64\":\""+enc(api)+"\"");
   if(a.getPassword().length!=0&&b.getPassword().length!=0){
     var data=new ArrayList<>(info);
     data.add(new String(a.getPassword()));data.add(new String(b.getPassword()));
     values.add("\"SWIM_CONFIG\":\""+String.join(".",data.stream().map(Enroll::enc).toList())+"\"");
   }
   if(values.isEmpty()||(a.getPassword().length==0)!=(b.getPassword().length==0))System.exit(3);
   var pb=new ProcessBuilder("node","node_modules/wrangler/bin/wrangler.js","secret","bulk","--config","monitor/wrangler.json");
   pb.redirectOutput(ProcessBuilder.Redirect.DISCARD);pb.redirectError(ProcessBuilder.Redirect.DISCARD);
   var child=pb.start();
   try(var out=child.getOutputStream()){out.write(("{"+String.join(",",values)+"}").getBytes(StandardCharsets.UTF_8));}
   int status=child.waitFor();
   System.out.println("Secret upload exit "+status+" fields "+values.size());
   System.exit(status);
 }
}
