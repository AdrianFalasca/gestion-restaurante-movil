import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.ionic.starter',
  appName: 'saosaApp',
  webDir: 'www',
  // plugins: {
  //   SplashScreen: {
  //     launchShowDuration: 2000,
  //     launchAutoHide: true,
  //     launchFadeOutDuration: 250,
  //   }
  // },
  plugins: {
  StatusBar: {
    overlaysWebView: false,
  },
},
  
  

  android: {
    backgroundColor: '#000000'
  }
};

export default config;