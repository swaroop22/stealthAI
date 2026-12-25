// Transcribes an audio file on this Mac with Apple's on-device recognizer. Nothing is uploaded.
// Usage: transcribe <audio file>   Prints JSON lines: {"start": seconds, "text": "..."}
#import <AVFoundation/AVFoundation.h>
#import <Speech/Speech.h>

static const double kMaxSeconds = 50;     // Keep each request under Apple's limit of about a minute
static const double kPauseSeconds = 1.0;  // A pause this long starts a new line
static const double kWindowSeconds = 0.1; // Loudness is measured in steps of this length
static const float kMaxGain = 30;

static void fail(NSString *message) {
    fprintf(stderr, "%s\n", message.UTF8String);
    exit(1);
}

static void printLine(double start, NSArray<NSString *> *words) {
    if (words.count == 0) return;
    NSDictionary *line = @{@"start" : @(round(start * 10) / 10), @"text" : [words componentsJoinedByString:@" "]};
    NSData *json = [NSJSONSerialization dataWithJSONObject:line options:0 error:nil];
    fwrite(json.bytes, 1, json.length, stdout);
    fputc('\n', stdout);
    fflush(stdout);
}

static void printSegments(NSArray<SFTranscriptionSegment *> *segments, double offset) {
    NSMutableArray<NSString *> *words = [NSMutableArray array];
    double lineStart = 0, previousEnd = 0;
    for (SFTranscriptionSegment *segment in segments) {
        if (segment.substring.length == 0) continue;
        if (words.count > 0 && segment.timestamp - previousEnd > kPauseSeconds) {
            printLine(offset + lineStart, words);
            [words removeAllObjects];
        }
        if (words.count == 0) lineStart = segment.timestamp;
        [words addObject:segment.substring];
        previousEnd = segment.timestamp + segment.duration;
    }
    printLine(offset + lineStart, words);
}

// Finds stretches of sound separated by pauses. Each range is in loudness windows.
static NSArray<NSValue *> *findUtterances(const float *levels, NSUInteger count) {
    NSMutableArray<NSNumber *> *sorted = [NSMutableArray arrayWithCapacity:count];
    for (NSUInteger i = 0; i < count; i++) [sorted addObject:@(levels[i])];
    [sorted sortUsingSelector:@selector(compare:)];
    // The quietest tenth is background noise. The limits cover recordings that are all speech or digital silence.
    float threshold = fminf(fmaxf(sorted[count / 10].floatValue * 2, 0.0015f), 0.01f);

    NSUInteger pause = (NSUInteger)(kPauseSeconds / kWindowSeconds), padding = 3, longest = (NSUInteger)(kMaxSeconds / kWindowSeconds);
    NSMutableArray<NSValue *> *ranges = [NSMutableArray array];
    NSUInteger i = 0;
    while (i < count) {
        if (levels[i] < threshold) {
            i++;
            continue;
        }
        NSUInteger start = i, lastLoud = i, loudCount = 0;
        for (; i < count && i - lastLoud <= pause && i - start < longest; i++) {
            if (levels[i] >= threshold) {
                lastLoud = i;
                loudCount++;
            }
        }
        NSUInteger end = lastLoud + 1;
        if (i - start >= longest) {
            // Too long for one request: cut at the quietest moment in the last 10 seconds, not inside a word
            end = i - 1;
            for (NSUInteger k = i - (NSUInteger)(10 / kWindowSeconds); k < i; k++) {
                if (levels[k] < levels[end]) end = k;
            }
            i = end;
        }
        if (loudCount < 3) continue; // A click, not a word
        NSUInteger from = start > padding ? start - padding : 0, to = MIN(end + padding, count);
        [ranges addObject:[NSValue valueWithRange:NSMakeRange(from, to - from)]];
    }
    return ranges;
}

static void transcribeChunk(SFSpeechRecognizer *recognizer, AVAudioPCMBuffer *buffer, double offset) {
    SFSpeechAudioBufferRecognitionRequest *request = [SFSpeechAudioBufferRecognitionRequest new];
    request.requiresOnDeviceRecognition = YES;
    request.shouldReportPartialResults = YES;
    request.addsPunctuation = YES;
    request.taskHint = SFSpeechRecognitionTaskHintDictation;
    request.contextualStrings = @[
        @"API", @"HTTP", @"TCP", @"UDP", @"DNS", @"PostgreSQL", @"Redis", @"Kafka", @"Docker", @"Kubernetes", @"AWS", @"GCP", @"Azure",
        @"SQL", @"NoSQL", @"React", @"TypeScript", @"JavaScript", @"Python", @"GraphQL", @"hash map", @"BigQuery", @"Snowflake",
        @"Databricks", @"PySpark", @"Apache Spark", @"dbt"
    ];

    __block BOOL done = NO;
    __block BOOL failed = NO;
    __block SFTranscription *open = nil; // Heard, but not yet printed
    SFSpeechRecognitionTask *task = [recognizer recognitionTaskWithRequest:request resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
        if (done) return;
        if (result.bestTranscription.segments.count > 0) open = result.bestTranscription;
        // After a pause the recognizer finishes an utterance and starts again from empty, so print each one as it ends
        if (open && (result.speechRecognitionMetadata || result.isFinal)) {
            if (result.bestTranscription.segments.count > 0) printSegments(open.segments, offset);
            open = nil;
        }
        if (error || result.isFinal) {
            if (open) printSegments(open.segments, offset);
            // 1110 means no speech was found, which is normal for a quiet stretch
            failed = error && error.code != 1110;
            if (failed) fprintf(stderr, "%s\n", error.localizedDescription.UTF8String);
            done = YES;
        }
    }];
    [request appendAudioPCMBuffer:buffer];
    [request endAudio];
    NSDate *limit = [NSDate dateWithTimeIntervalSinceNow:90];
    while (!done && limit.timeIntervalSinceNow > 0) [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]];
    if (!done) {
        [task cancel];
        fail(@"The speech recognizer did not respond.");
    }
    if (failed) exit(1);
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc != 2) fail(@"Usage: transcribe <audio file>");
        SFSpeechRecognizer *recognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:@"en-US"]];
        if (!recognizer.supportsOnDeviceRecognition) fail(@"This Mac does not support on-device speech recognition.");
        NSError *error = nil;
        AVAudioFile *file = [[AVAudioFile alloc] initForReading:[NSURL fileURLWithPath:@(argv[1])] error:&error];
        if (!file) fail(error.localizedDescription);

        double rate = file.processingFormat.sampleRate;
        NSUInteger window = (NSUInteger)(rate * kWindowSeconds), count = (NSUInteger)file.length / window;
        if (count == 0) return 0;

        // First pass: loudness only, so long recordings are never held in memory
        float *levels = calloc(count, sizeof(float));
        AVAudioPCMBuffer *step = [[AVAudioPCMBuffer alloc] initWithPCMFormat:file.processingFormat frameCapacity:(AVAudioFrameCount)window];
        for (NSUInteger i = 0; i < count; i++) {
            if (![file readIntoBuffer:step error:&error]) fail(error.localizedDescription);
            float sum = 0;
            for (AVAudioFrameCount j = 0; j < step.frameLength; j++) sum += step.floatChannelData[0][j] * step.floatChannelData[0][j];
            levels[i] = sqrtf(sum / fmaxf(1, step.frameLength));
        }

        for (NSValue *value in findUtterances(levels, count)) {
            @autoreleasepool {
                NSRange range = value.rangeValue;
                AVAudioFrameCount frames = (AVAudioFrameCount)(range.length * window);
                AVAudioPCMBuffer *buffer = [[AVAudioPCMBuffer alloc] initWithPCMFormat:file.processingFormat frameCapacity:frames];
                file.framePosition = range.location * window;
                if (![file readIntoBuffer:buffer frameCount:frames error:&error]) fail(error.localizedDescription);

                // Distant voices are often too quiet for the recognizer, so bring each utterance up to a normal level
                float peak = 0, *samples = buffer.floatChannelData[0];
                for (AVAudioFrameCount i = 0; i < buffer.frameLength; i++) peak = fmaxf(peak, fabsf(samples[i]));
                float gain = peak > 0 ? fminf(kMaxGain, 0.7f / peak) : 1;
                for (AVAudioFrameCount i = 0; i < buffer.frameLength; i++) samples[i] *= gain;

                transcribeChunk(recognizer, buffer, range.location * kWindowSeconds);
            }
        }
        free(levels);
    }
    return 0;
}
