#include <windows.h>
#include <string>
int main(){HANDLE i=GetStdHandle(STD_INPUT_HANDLE),o=GetStdHandle(STD_OUTPUT_HANDLE);char b[65536];DWORD n,w;WriteFile(o,"{\"ready\":1}\n",12,&w,0);std::string s;while(ReadFile(i,b,sizeof b,&n,0)&&n){s.append(b,n);size_t p;while((p=s.find('\n'))!=std::string::npos){WriteFile(o,s.data(),(DWORD)p+1,&w,0);s.erase(0,p+1);}}}
