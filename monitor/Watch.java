import com.codahale.metrics.MetricRegistry;
import com.harris.cinnato.outputs.Output;
import com.harris.cinnato.solace.JMSConsumer;
import com.typesafe.config.*;
import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.io.*;
import javax.net.ssl.*;
import javax.xml.stream.*;
import java.util.*;
import java.nio.charset.StandardCharsets;

public final class Watch extends Output {
 static final long boot=System.currentTimeMillis();
 final XMLInputFactory xml=XMLInputFactory.newInstance();
 long messages,invalid,last,positions,flights;
 // Keep only whitelisted fields for the authenticated preview. No payload logs.
 record Row(long received,String json){}
 final Deque<Row> recent=new ArrayDeque<>();
 static final Set<String> paths=Set.of("track/trackNum","track/mrtTime","track/lat","track/lon",
   "track/reportedAltitude","flightPlan/acid","enhancedData/departureAirport",
   "enhancedData/destinationAirport","flightIdentification/tfdmId","arrival/runwayArrivalTime/estimated/time",
   "departure/offBlockTime/initial","departure/runwayDepartureTime/estimated/time");
 static final Set<String> attrs=Set.of("flightIdentification/aircraftIdentification",
   "departure/departurePointText","arrival/destinationPointText","arrival/runwayAssigned/runwayDesignator",
   "departure/runwayAssigned/runwayDesignator","tfdmFlightState/value");
 void trim(){
   long cutoff=System.currentTimeMillis()-90000;
   while(!recent.isEmpty()&&(recent.size()>5000||recent.peekFirst().received()<cutoff))recent.removeFirst();
 }
 synchronized String stream(){
   trim();
   var rows=new StringJoiner(",","[","]");
   for(Row r:recent)rows.add(r.json());
   return rows.toString();
 }
 boolean collect(XMLStreamReader r,List<Row> batch)throws Exception{
   var fields=new HashMap<String,Object>();
   var path=new ArrayDeque<String>();
   while(r.hasNext()){
     int token=r.next();
     if(token==XMLStreamConstants.END_ELEMENT){
       if(path.isEmpty())break;
       path.removeLast();
     }else if(token==XMLStreamConstants.START_ELEMENT){
       path.addLast(r.getLocalName());
       String name=String.join("/",path);
       for(int i=0;i<r.getAttributeCount();i++){
         String attr=r.getAttributeLocalName(i);
         if(attrs.contains(name+"/"+attr)||("tfdmFlightState".equals(r.getLocalName())&&"value".equals(attr)))
           fields.put(r.getLocalName().equals("tfdmFlightState")?"state":name+"/"+attr,r.getAttributeValue(i));
       }
       if(paths.contains(name)){
         fields.put(name,r.getElementText().trim());
         path.removeLast();
       }
     }
   }
   if(!fields.containsKey("track/mrtTime")&&!fields.containsKey("flightIdentification/aircraftIdentification"))return false;
   long at=System.currentTimeMillis();
   fields.put("received",at);
   batch.add(new Row(at,ConfigValueFactory.fromMap(fields).render(ConfigRenderOptions.concise())));return true;
 }
 volatile boolean connected;
 JMSConsumer client;
 Watch(Config c)throws Exception{
   super(c);
   xml.setProperty(XMLInputFactory.SUPPORT_DTD,false);
   xml.setProperty("javax.xml.stream.isSupportingExternalEntities",false);
 }
 public synchronized void output(String body,String headers){
   if(body.isBlank())return;
   try{
     var r=xml.createXMLStreamReader(new StringReader(body));
     long tracks=0,legs=0;var batch=new ArrayList<Row>();
     while(r.hasNext()){
       if(r.next()!=XMLStreamConstants.START_ELEMENT)continue;
       switch(r.getLocalName()){
         case "record" -> {if(collect(r,batch))tracks++;}
         case "flight" -> {collect(r,batch);legs++;}
         case "track" -> tracks++;
       }
     }
     r.close();recent.addAll(batch);trim();messages++;positions+=tracks;flights+=legs;last=System.currentTimeMillis();
   }catch(Exception ex){invalid++;}
 }
 synchronized String stats(){
   trim();
   long age=(System.currentTimeMillis()-(last==0?boot:last))/1000;
   return "{\"connected\":"+connected+",\"total\":"+messages+",\"age\":"+age+",\"invalid\":"+invalid+",\"tracks\":"+positions+",\"flights\":"+flights+"}";
 }
 static Watch create(boolean air,String[] info)throws Exception{
   String host=air?"ems4.swim.faa.gov":"ems3.swim.faa.gov";
   Config cfg=ConfigFactory.parseMap(Map.of("providerUrl","tcps://"+host+":55443","queue",info[air?1:2],
    "username",info[0],"connectionFactory",info[0]+".CF","vpn",air?"STDDS":"TFDM","password",info[air?3:4])).withFallback(ConfigFactory.load());
   Watch w=new Watch(cfg);
   new Thread(()->{
     try{
       try(var s=(SSLSocket)SSLSocketFactory.getDefault().createSocket(host,55443)){
         s.setSoTimeout(12000);var p=s.getSSLParameters();p.setEndpointIdentificationAlgorithm("HTTPS");s.setSSLParameters(p);s.startHandshake();
       }
       w.client=new JMSConsumer(cfg,new MetricRegistry(),w);
       w.client.connect();w.connected=true;
     }catch(Exception ex){w.connected=false;}
   }).start();
   return w;
 }
 public static void main(String[] args)throws Exception{
   if(args.length>0){
     var w=new Watch(ConfigFactory.empty());
     w.output("<message><track/><flight/></message>","");
     w.output("   ","");w.output("<bad>","");
     if(w.messages!=1||w.flights!=1||w.positions!=1||w.invalid!=1)throw new IOException();
     System.out.println(w.stats());return;
   }
   System.setOut(new PrintStream(OutputStream.nullOutputStream()));System.setErr(System.out);
   String[] info=Arrays.stream(System.getenv("SWIM_CONFIG").split("\\.")).map(v->new String(Base64.getDecoder().decode(v),StandardCharsets.UTF_8)).toArray(String[]::new);
   Watch air=create(true,info),surface=create(false,info);
   var server=HttpServer.create(new InetSocketAddress(8080),4);
   server.createContext("/stream",x->{
     byte[] bytes=("["+air.stream()+","+surface.stream()+"]").getBytes(StandardCharsets.UTF_8);
     x.sendResponseHeaders(200,bytes.length);x.getResponseBody().write(bytes);x.close();
   });
   server.createContext("/health",x->{
     byte[] bytes=("{\"tais\":"+air.stats()+",\"tfdm\":"+surface.stats()+"}").getBytes(StandardCharsets.US_ASCII);
     x.sendResponseHeaders(200,bytes.length);x.getResponseBody().write(bytes);x.close();
   });
   server.start();
 }
}
