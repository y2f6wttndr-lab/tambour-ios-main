import { registerPlugin } from '@capacitor/core';
const DVS = registerPlugin('DVSPlugin');

DVS.startListening();

DVS.addListener('dvsUpdate', (data) => {
    // data.position et data.speed
    // On met à jour une variable globale que le moteur audio peut lire
    window.DVS_POSITION = data.position;
    window.DVS_SPEED = data.speed;
});