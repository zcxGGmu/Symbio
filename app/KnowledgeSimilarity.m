// Local sentence models only. Never request model assets or store text.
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

// The helper writes little-endian float32 values (both supported Mac architectures).
// The caller binds each normalized payload to the language and model revision.
static id encode(NLEmbedding *model, NSString *text) {
    NSUInteger n = model.dimension;
    if (!n || n > 4096 || !model.revision || !model.language) return NSNull.null;
    NSMutableData *data = [NSMutableData dataWithLength:n * sizeof(float)];
    float *values = data.mutableBytes;
    if (![model getVector:values forString:text]) return NSNull.null;
    double norm = 0;
    for (NSUInteger i = 0; i < n; i++) norm += (double)values[i] * values[i];
    if (!isfinite(norm) || norm <= 0) return NSNull.null;
    norm = sqrt(norm);
    for (NSUInteger i = 0; i < n; i++) values[i] /= norm;
    return @[model.language, @(model.revision), [data base64EncodedStringWithOptions:0]];
}

static NSArray *models(void) {
    NSMutableArray *result = [NSMutableArray array];
    for (NLLanguage lang in @[NLLanguageSimplifiedChinese, NLLanguageEnglish]) {
        NLEmbedding *model = [NLEmbedding sentenceEmbeddingForLanguage:lang];
        [result addObject:@[lang, @(model.revision), @(model.dimension)]];
    }
    return result;
}

static NSArray *batch(NSArray *snippets, NSString *query, BOOL encoding) {
    NLLanguage lang = encoding ? nil : language(query);
    NLEmbedding *model = lang ? [NLEmbedding sentenceEmbeddingForLanguage:lang] : nil;
    NSArray *vector = [model vectorForString:query];
    NSMutableArray *results = [NSMutableArray arrayWithCapacity:snippets.count];
    for (NSUInteger i = 0; i < snippets.count; ++i) [results addObject:NSNull.null];
    NSUInteger workers = encoding || vector.count ? MIN(4, snippets.count) : 0;
    dispatch_apply(workers, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^(size_t worker) {
        @autoreleasepool {
            // Give each worker its own model per language, including a negative availability cache.
            NSMutableDictionary *encoders = [NSMutableDictionary dictionary];
            for (NSUInteger i = worker; i < snippets.count; i += workers) @autoreleasepool {
                id part = snippets[i];
                NLLanguage key = language(part);
                if (!key || (!encoding && ![key isEqual:lang])) continue;
                if (!encoders[key]) encoders[key] = [NLEmbedding sentenceEmbeddingForLanguage:key] ?: NSNull.null;
                if (encoders[key] == NSNull.null) continue;
                NLEmbedding *encoder = encoders[key];
                id value = encoding ? encode(encoder, part) : cosine(vector, [encoder vectorForString:part]);
                @synchronized (results) { results[i] = value; }
            }
        }
    });
    return results;
}

int main(void) {
    @autoreleasepool {
        NSData *data = [NSFileHandle.fileHandleWithStandardInput readDataToEndOfFile];
        if (!data.length || data.length > 320000) return 1;
        id request = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
        if (![request isKindOfClass:NSDictionary.class]) return 1;
        NSArray *results;
        if ([request[@"op"] isEqual:@"models"]) {
            results = models();
        } else {
            NSArray *snippets = request[@"snippets"];
            if (![snippets isKindOfClass:NSArray.class] || snippets.count > 128) return 1;
            results = batch(snippets, request[@"query"], [request[@"op"] isEqual:@"encode"]);
        }
        NSData *reply = [NSJSONSerialization dataWithJSONObject:results options:0 error:NULL];
        if (!reply) return 2;
        [NSFileHandle.fileHandleWithStandardOutput writeData:reply];
    }
    return 0;
}
