using System;using System.IO;using System.Text;
class P{static void Main(){var i=new StreamReader(Console.OpenStandardInput(),new UTF8Encoding(false));var o=new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false));o.AutoFlush=true;o.Write("{\"ready\":1}\n");string l;while((l=i.ReadLine())!=null)o.Write(l+"\n");}}
