// ---- Main Initialization ----
// Standalone file:// bootstrap for offline.html. This block is inlined by
// tools/build_offline.py; keep it in sync with js/main.js wiring.
const saveStore = new SaveStore();
let session = null;
let mainMenuDialog = null;
let weaponSelectDialog = null;
let optionsDialog = null;
const audio = new AudioManager(gameConfig.audio, saveStore.storage);
const shop = new Shop(shopConfig, saveStore, weaponConfig);
weaponSelectDialog = new StartingWeaponDialog();
let gameOverDialog = null;
const shopDialog = new ShopDialog({
  shop,
  onChange: () => { if (gameOverDialog) gameOverDialog.refresh(); },
});
gameOverDialog = new GameOverDialog({
  onRestart: () => {
    shopDialog.close();
    requestWeaponSelection(() => {
      if (gameOverDialog.result) gameOverDialog.show(gameOverDialog.result);
    });
  },
  onOpenShop: () => shopDialog.show(),
  getTotalCoins: () => saveStore.data.coins,
  enemyData: enemyConfig,
  progressionData: progressionConfig,
});
optionsDialog = new OptionsDialog({
  saveStore,
  audio,
  onChange: () => {
    if (shopDialog.isOpen) shopDialog.render();
    if (gameOverDialog) gameOverDialog.refresh();
  },
});

function requestWeaponSelection(onCancel = null) {
  weaponSelectDialog.show(
    shop.getUnlockedWeaponChoices(),
    (choice) => startGame(choice.id),
    onCancel,
  );
}

function startGame(startingWeapon = null) {
  if (!startingWeapon) {
    requestWeaponSelection();
    return null;
  }
  if (session) session.destroy();
  const canvas = document.querySelector('#game-canvas');
  session = createSession({
    config: gameConfig,
    weaponData: weaponConfig,
    startingWeapon,
    enemyData: enemyConfig,
    progressionData: progressionConfig,
    waveData: waveConfig,
    secondaryWeaponData: secondaryWeaponConfig,
    audio,
    shop,
    saveStore,
    gameOverDialog,
    shopDialog,
    optionsDialog,
    weaponSelectDialog,
    canvas,
    onRunEnd: (result) => gameOverDialog.show(result),
  });
  session.engine.start();
  return session;
}

const forgeOpenBtn = document.querySelector('#forge-open');
const shopOpenBtn = document.querySelector('#shop-open');
const optionsOpenBtn = document.querySelector('#options-open');
if (forgeOpenBtn) forgeOpenBtn.addEventListener('click', () => {
  if (session && session.forgeDialog) session.forgeDialog.show();
});
if (shopOpenBtn) shopOpenBtn.addEventListener('click', () => shopDialog.show());
if (optionsOpenBtn) optionsOpenBtn.addEventListener('click', () => optionsDialog.show());
const resetConfirmBtn = document.querySelector('#reset-confirm');
const resetCancelBtn = document.querySelector('#reset-cancel');
if (resetConfirmBtn) resetConfirmBtn.addEventListener('click', () => {
  saveStore.reset();
  const resetDialog = document.querySelector('#reset-dialog');
  if (resetDialog) {
    if (typeof resetDialog.close === 'function') resetDialog.close();
    else resetDialog.removeAttribute('open');
  }
  if (!mainMenuDialog || !mainMenuDialog.isOpen) requestWeaponSelection();
});
if (resetCancelBtn) resetCancelBtn.addEventListener('click', () => {
  const resetDialog = document.querySelector('#reset-dialog');
  if (resetDialog) {
    if (typeof resetDialog.close === 'function') resetDialog.close();
    else resetDialog.removeAttribute('open');
  }
});
mainMenuDialog = new MainMenuDialog({
  onStart: () => {
    requestWeaponSelection(() => {
      if (mainMenuDialog) mainMenuDialog.show();
    });
  },
  onShop: () => shopDialog.show(),
  onOptions: () => optionsDialog.show(),
});
mainMenuDialog.show();
