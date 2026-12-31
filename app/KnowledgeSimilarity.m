// One batch, one local sentence model. Never request model assets or store text.
#import <Foundation/Foundation.h>
#import <NaturalLanguage/NaturalLanguage.h>
#import <math.h>

static NLLanguage language(id text) {
    if (![text isKindOfClass:NSString.class] || ![text length] || [text length] > 800) return nil;
    // Prefer Han text in mixed labels such as "AI 助手". Exclude kana and Hangul.
    NSUInteger han = 0, latin = 0;
    for (NSUInteger i = 0; i < [text length]; ++i) {
        unichar c = [text characterAtIndex:i];
        if ((c >= 0x3040 && c <= 0x30ff) || (c >= 0xac00 && c <= 0xd7af)) return nil;
        if (c >= 0x3400 && c <= 0x9fff) han++;
        if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')) latin++;
    }
    if (han && han * 4 >= latin) return NLLanguageSimplifiedChinese;
    // Leading acronyms can dominate short queries such as “AI agent memory” and “AI 助手”.
    NSString *sample = [text stringByReplacingOccurrencesOfString:@"(?<![a-zA-Z])[A-Z]{2,}(?![a-zA-Z])"
                                                      withString:@" " options:NSRegularExpressionSearch
                                                           range:NSMakeRange(0, [text length])];
    NLLanguage lang = [NLLanguageRecognizer dominantLanguageForString:sample];
    if ([lang isEqual:NLLanguageSimplifiedChinese] || [lang isEqual:NLLanguageEnglish]) return lang;
    return nil;
}

// Compute the cosine directly. Sentence model distances need not equal 1 - cosine.
static id cosine(NSArray<NSNumber *> *a, NSArray<NSNumber *> *b) {
    if (!a.count || a.count != b.count) return NSNull.null;
    double dot = 0, aa = 0, bb = 0;
    for (NSUInteger i = 0; i < a.count; ++i) {
        double x = a[i].doubleValue, y = b[i].doubleValue;
        dot += x * y;
        aa += x * x;
        bb += y * y;
    }
    if (!(aa > 0 && bb > 0)) return NSNull.null;
    double score = dot / sqrt(aa * bb);
    return isfinite(score) ? @(fmax(-1, fmin(1, score))) : NSNull.null;
}

int main(void) {
    @autoreleasepool {
        NSData *data = [NSFileHandle.fileHandleWithStandardInput readDataToEndOfFile];
        if (!data.length || data.length > 320000) return 1;
        id request = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
        if (![request isKindOfClass:NSDictionary.class]) return 1;
        NSString *query = request[@"query"];
        NSArray *snippets = request[@"snippets"];
        if (![snippets isKindOfClass:NSArray.class] || snippets.count > 128) return 1;
        NLLanguage lang = language(query);
        NLEmbedding *model = lang ? [NLEmbedding sentenceEmbeddingForLanguage:lang] : nil;
        NSArray *vector = [model vectorForString:query];
        NSMutableArray *scores = [NSMutableArray arrayWithCapacity:snippets.count];
        for (NSUInteger i = 0; i < snippets.count; ++i) [scores addObject:NSNull.null];
        NSUInteger workers = vector.count ? MIN(4, snippets.count) : 0;
        dispatch_apply(workers, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^(size_t worker) {
            @autoreleasepool {
                NLEmbedding *encoder = [NLEmbedding sentenceEmbeddingForLanguage:lang];
                for (NSUInteger i = worker; i < snippets.count; i += workers) @autoreleasepool {
                    id part = snippets[i];
                    if (![lang isEqual:language(part)]) continue;
                    id value = cosine(vector, [encoder vectorForString:part]);
                    @synchronized (scores) { scores[i] = value; }
                }
            }
        });
        NSData *reply = [NSJSONSerialization dataWithJSONObject:scores options:0 error:NULL];
        if (!reply) return 2;
        [NSFileHandle.fileHandleWithStandardOutput writeData:reply];
    }
    return 0;
}
