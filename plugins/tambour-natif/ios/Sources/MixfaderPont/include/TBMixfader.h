// TAMBOUR — pont vers le SDK Mixfader (Djit SAS, Apache 2.0), écrit en Objective-C pour appeler le SDK
// avec ses noms exacts. Le Swift du module natif ne voit que cette petite classe.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface TBMixfader : NSObject
/// position du fader, telle que le SDK la donne (0 à 1)
@property (nonatomic, copy, nullable) void (^onFader)(float value);
/// état : bluetooth (pas encore prêt ou éteint), recherche, connexion, connecte, deconnecte, echec
@property (nonatomic, copy, nullable) void (^onState)(NSString *state);
/// cherche le Mixfader (dès que le Bluetooth est prêt), s'y connecte, et se reconnecte s'il se perd
- (void)start;
- (void)stop;
@end

NS_ASSUME_NONNULL_END
