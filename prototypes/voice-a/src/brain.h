#pragma once
#ifdef __cplusplus
extern "C" {
#endif
int mind_init(const char *model);
void mind_cancel(void);
char *mind_ask(const char *prompt);
#ifdef __cplusplus
}
#endif
