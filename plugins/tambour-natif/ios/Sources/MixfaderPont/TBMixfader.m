// TAMBOUR — pont vers le SDK Mixfader (voir include/TBMixfader.h et MIXFADER-LISEZMOI.md).
#import "TBMixfader.h"
#import <CoreBluetooth/CoreBluetooth.h>
#import <MixfaderSDK_iOS/MixfaderSDK_iOS.h>

@interface TBMixfader () <MXFSessionScanObserver, MXFConnectObserver, MXFFaderObserver>
@property (nonatomic, strong, nullable) MXFMixfaderInterface *device;
@property (nonatomic) BOOL wanted;
@property (nonatomic) BOOL scanning;
@end

@implementation TBMixfader

- (void)say:(NSString *)s { if (self.onState) self.onState(s); }

- (void)start {
    self.wanted = YES;
    MXFSession *s = [MXFSession defaultSession];
    [s addScanObserver:self];
    [s startSession:YES];
    [self next];
}

- (void)stop {
    self.wanted = NO;
    MXFSession *s = [MXFSession defaultSession];
    if (self.scanning) { self.scanning = NO; [s stopScanPeripheral:nil]; }
    MXFMixfaderInterface *m = self.device;
    [self drop];
    if (m && m.connected) [m disconnectWithCompletion:nil];
    [s removeScanObserver:self];
}

// le scan n'est possible qu'une fois le Bluetooth allumé et prêt : sinon on attend didUpdateBLEState
- (void)next {
    if (!self.wanted || self.device || self.scanning) return;
    MXFSession *s = [MXFSession defaultSession];
    if ([s bleState] != CBCentralManagerStatePoweredOn) { [self say:@"bluetooth"]; return; }
    MXFMixfaderInterface *known = [[s mixfaders] firstObject];
    if (known) { [self take:known]; return; }
    self.scanning = YES;
    [self say:@"recherche"];
    __weak TBMixfader *w = self;
    [s startScanWithDuration:20 change:^(MXFMixfaderInterface * _Nullable m, NSError * _Nullable e) {
        dispatch_async(dispatch_get_main_queue(), ^{
            TBMixfader *me = w; if (!me) return;
            if (e) { me.scanning = NO; [me say:@"echec"]; [me later]; return; }
            if (m) [me take:m];
        });
    }];
}

// nouvel essai dans 3 s (Mixfader éteint, pris par une autre app, hors de portée…)
- (void)later {
    __weak TBMixfader *w = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(3 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{ [w next]; });
}

- (void)take:(MXFMixfaderInterface *)m {
    if (self.device) return;
    self.device = m;
    if (self.scanning) { self.scanning = NO; [[MXFSession defaultSession] stopScanPeripheral:nil]; }
    [m addConnectionObserver:self];
    [m addFaderObserver:self];
    if (m.connected) { [self ready:m]; return; }
    [self say:@"connexion"];
    __weak TBMixfader *w = self;
    [m connectWithCompletion:^(MXFConnectEvent ev, NSError * _Nullable e) {
        dispatch_async(dispatch_get_main_queue(), ^{
            TBMixfader *me = w; if (!me) return;
            if (e || ev == CONNECT_FAIL) { [me say:@"echec"]; [me drop]; [me later]; }
            else if (ev == CONNECT_SUCCESS) [me ready:m];
        });
    }];
}

// connecté : la position du fader doit être envoyée (réglage gardé dans le Mixfader, parfois coupé par une autre app)
- (void)ready:(MXFMixfaderInterface *)m {
    [m changeFaderNotificationMode:FADER_NOTIFY_ON_VALUE_CHANGE];
    if (![m faderNotificationEnable]) [m faderNotificationEnable:YES completion:nil];
    [self say:@"connecte"];
    if (self.onFader) self.onFader([m faderValue]);
}

- (void)drop {
    MXFMixfaderInterface *m = self.device;
    if (!m) return;
    [m removeConnectionObserver:self];
    [m removeFaderObserver:self];
    self.device = nil;
}

#pragma mark - MXFSessionScanObserver

- (void)session:(MXFSession *)session didUpdateBLEState:(CBCentralManagerState)state {
    dispatch_async(dispatch_get_main_queue(), ^{ [self next]; });
}

- (void)session:(MXFSession *)session didScanMixfader:(MXFMixfaderInterface *)mixfader {
    dispatch_async(dispatch_get_main_queue(), ^{ if (self.wanted) [self take:mixfader]; });
}

- (void)session:(MXFSession *)session didEndScan:(NSArray *)mixfaders {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (!self.scanning) return;
        self.scanning = NO;
        if (!self.device) { [self say:@"absent"]; [self later]; }
    });
}

#pragma mark - MXFConnectObserver

- (void)mixfaderDidConnect:(MXFMixfaderInterface *)mixfader {
    dispatch_async(dispatch_get_main_queue(), ^{ [self ready:mixfader]; });
}

- (void)mixfader:(MXFMixfaderInterface *)mixfader didDisconnect:(NSError *)error {
    dispatch_async(dispatch_get_main_queue(), ^{ [self say:@"deconnecte"]; [self drop]; [self later]; });
}

- (void)mixfader:(MXFMixfaderInterface *)mixfader didFailConnect:(NSError *)error {
    dispatch_async(dispatch_get_main_queue(), ^{ [self say:@"echec"]; [self drop]; [self later]; });
}

#pragma mark - MXFFaderObserver

- (void)mixfader:(MXFMixfaderInterface *)mixfader didUpdateFaderValue:(float)faderValue {
    if (self.onFader) self.onFader(faderValue);
}

@end
