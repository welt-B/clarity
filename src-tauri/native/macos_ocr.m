#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <ImageIO/ImageIO.h>
#import <CoreGraphics/CoreGraphics.h>
#include <stdlib.h>
#include <string.h>

static char *dup_nsstring(NSString *str) {
    if (str == nil) {
        return NULL;
    }
    const char *utf8 = [str UTF8String];
    if (utf8 == NULL) {
        return NULL;
    }
    return strdup(utf8);
}

// Returns 0 on success (writing recognized text to *out_text), non-zero on error (*out_err).
int clarity_macos_ocr(
    const unsigned char *png_bytes,
    size_t png_len,
    char **out_text,
    char **out_err
) {
    if (out_text != NULL) *out_text = NULL;
    if (out_err != NULL) *out_err = NULL;

    if (png_bytes == NULL || png_len == 0) {
        if (out_err != NULL) *out_err = dup_nsstring(@"Empty image buffer");
        return 1;
    }

    @autoreleasepool {
        if (@available(macOS 10.15, *)) {
            NSData *data = [NSData dataWithBytes:png_bytes length:png_len];
            CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data, NULL);
            if (source == NULL) {
                if (out_err != NULL) *out_err = dup_nsstring(@"Failed to create image source");
                return 2;
            }

            CGImageRef cgImage = CGImageSourceCreateImageAtIndex(source, 0, NULL);
            CFRelease(source);
            if (cgImage == NULL) {
                if (out_err != NULL) *out_err = dup_nsstring(@"Failed to decode image");
                return 3;
            }

            __block NSMutableArray<NSString *> *lines = [NSMutableArray array];
            __block NSError *requestError = nil;

            VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc]
                initWithCompletionHandler:^(VNRequest *req, NSError *err) {
                    if (err != nil) {
                        requestError = err;
                        return;
                    }
                    for (id obs in req.results) {
                        if ([obs isKindOfClass:[VNRecognizedTextObservation class]]) {
                            VNRecognizedTextObservation *textObs = (VNRecognizedTextObservation *)obs;
                            VNRecognizedText *top = [[textObs topCandidates:1] firstObject];
                            if (top != nil && top.string.length > 0) {
                                NSString *trimmed = [top.string stringByTrimmingCharactersInSet:
                                    [NSCharacterSet whitespaceAndNewlineCharacterSet]];
                                if (trimmed.length > 0) {
                                    [lines addObject:trimmed];
                                }
                            }
                        }
                    }
                }];

            request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
            request.usesLanguageCorrection = YES;
            if (@available(macOS 12.0, *)) {
                request.recognitionLanguages = @[@"zh-Hans", @"zh-Hant", @"en-US", @"ja-JP", @"ko-KR"];
            } else {
                request.recognitionLanguages = @[@"zh-Hans", @"en-US"];
            }

            VNImageRequestHandler *handler = [[VNImageRequestHandler alloc]
                initWithCGImage:cgImage
                        options:@{}];
            NSError *performError = nil;
            BOOL ok = [handler performRequests:@[request] error:&performError];
            CGImageRelease(cgImage);

            if (!ok || performError != nil) {
                NSString *msg = performError ? performError.localizedDescription : @"Vision OCR request failed";
                if (out_err != NULL) *out_err = dup_nsstring(msg);
                return 4;
            }
            if (requestError != nil) {
                if (out_err != NULL) *out_err = dup_nsstring(requestError.localizedDescription);
                return 5;
            }

            NSString *joined = [lines componentsJoinedByString:@"\n"];
            if (out_text != NULL) {
                *out_text = dup_nsstring(joined ?: @"");
            }
            return 0;
        } else {
            if (out_err != NULL) *out_err = dup_nsstring(@"macOS Vision OCR requires macOS 10.15 or later");
            return 6;
        }
    }
}

void clarity_free_string(char *ptr) {
    if (ptr != NULL) {
        free(ptr);
    }
}
