#include "brain.h"
#include "llama.h"
#include <string>
#include <cstring>
#include <vector>
#include <atomic>
#include <cstdio>
static llama_context *ctx=nullptr;
static llama_model *model=nullptr;
static std::atomic<bool> halt(false);
static void quiet(ggml_log_level, const char *, void*){}
int mind_init(const char *name) {
 if(ctx) return 1;
 llama_log_set(quiet,nullptr);
 llama_backend_init();
 auto p=llama_model_default_params();p.n_gpu_layers=99;
 model=llama_model_load_from_file(name,p);if(!model)return 0;
 auto c=llama_context_default_params();c.n_ctx=3072;c.n_batch=512;c.n_threads=4;c.n_threads_batch=4;
 ctx=llama_init_from_model(model,c);return ctx!=nullptr;
}
void mind_cancel(){halt=true;}
char *mind_ask(const char *prompt){
 if(!ctx)return nullptr;halt=false;
 auto *v=llama_model_get_vocab(model);
 std::vector<llama_token> t(2900);
 auto n=llama_tokenize(v,prompt,(int)strlen(prompt),t.data(),(int)t.size(),false,true);
 if(n<=0)return nullptr;
 llama_memory_clear(llama_get_memory(ctx),true);
 for(int i=0;i<n;i+=512){
   if(halt||llama_decode(ctx,llama_batch_get_one(t.data()+i,std::min(n-i,512)))!=0)return nullptr;
 }
 auto s=llama_sampler_chain_init(llama_sampler_chain_default_params());
 llama_sampler_chain_add(s,llama_sampler_init_penalties(90,1.09f,0,0));
 llama_sampler_chain_add(s,llama_sampler_init_top_k(20));
 llama_sampler_chain_add(s,llama_sampler_init_top_p(0.84f,1));
 llama_sampler_chain_add(s,llama_sampler_init_temp(0.42f));
 llama_sampler_chain_add(s,llama_sampler_init_dist(17));
 std::string r;
 int sentences=0;
 for(int i=0;i<130&&!halt;i++){
   auto token=llama_sampler_sample(s,ctx,-1);
   if(llama_vocab_is_eog(v,token))break;
   char buf[256];int len=llama_token_to_piece(v,token,buf,sizeof(buf),0,false);
   if(len<0)break;r.append(buf,len);
   std::string chunk(buf,len);
   if(chunk.find("。")!=std::string::npos||chunk.find("？")!=std::string::npos||chunk.find("！")!=std::string::npos){
     if(++sentences>=3||r.size()>180)break;
   }
   if(llama_decode(ctx,llama_batch_get_one(&token,1))!=0)break;
 }
 llama_sampler_free(s);
 llama_memory_clear(llama_get_memory(ctx),true);
 return halt?nullptr:strdup(r.c_str());
}
