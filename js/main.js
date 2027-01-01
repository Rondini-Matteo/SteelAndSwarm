import { SaveStore } from './core/save.js';
import { AudioManager } from './core/audio.js';
import { createSession } from './game/session.js';
import { Shop } from './game/shop.js';
import { GameOverDialog, MainMenuDialog } from './ui/menus.js';
import { StartingWeaponDialog } from './ui/startingWeapon.js';
import { ShopDialog } from './ui/shopUI.js';
import { OptionsDialog } from './ui/options.js';
import { createMenuScene } from './ui/menuScene.js';
import { configureIcons } from './ui/icons.js';

let dataPromise = null;
let session = null;
let shop = null;
let shopDialog = null;
let optionsDialog = null;
let gameOverDialog = null;
let mainMenuDialog = null;
let weaponSelectDialog = null;
let audio = null;
let menuScene = null;
const saveStore = new SaveStore();

/** @param {URL} url @returns {Promise<object>} */
async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to load game data: ${response.status}`);
  return response.json();
}

/** @returns {Promise<object>} cached game and shop data */
async function loadData() {
  if (!dataPromise) {
    dataPromise = Promise.all([
      loadJson(new URL('./data/game.json', import.meta.url)),
      loadJson(new URL('./data/weapons.json', import.meta.url)),
      loadJson(new URL('./data/enemies.json', import.meta.url)),
      loadJson(new URL('./data/progression.json', import.meta.url)),
      loadJson(new URL('./data/waves.json', import.meta.url)),
      loadJson(new URL('./data/shop.json', import.meta.url)),
      loadJson(new URL('./data/secondaryWeapons.json', import.meta.url)),
    ]).then(([config, weapons, enemies, progression, waves, shopData, secondaryWeaponData]) => ({
      config,
      weapons,
      enemies,
      progression,
      waves,
      shop: shopData,
      secondaryWeapons: secondaryWeaponData,
    }));
  }
  return dataPromise;
}

/** @param {unknown} error */
function showError(error) {
  console.error(error);
  const status = document.querySelector('#status');
  if (status) status.textContent = 'Unable to start the game. Use offline.html for file:// play.';
}

/** Initialize the shared save, shop, audio, and result UI once. */
function ensureSharedUI(data) {
  if (shop) return;
  configureIcons({
    weapons: data.weapons,
    progression: data.progression,
    secondaryWeapons: data.secondaryWeapons,
    shop: data.shop,
    colors: data.config.icons,
  });
  shop = new Shop(data.shop, saveStore, data.weapons);
  audio = new AudioManager(data.config.audio, saveStore.storage);
  weaponSelectDialog = new StartingWeaponDialog();
  const menuSceneCanvas = document.querySelector('#menu-scene-canvas');
  if (menuSceneCanvas) {
    menuScene = createMenuScene(menuSceneCanvas, {
      config: data.config.menuScene,
      playerConfig: data.config.player,
      weaponData: data.weapons,
      getUnlockedWeapons: () => saveStore.data.unlockedWeapons,
    });
  }
  shopDialog = new ShopDialog({
    shop,
    onChange: () => {
      if (gameOverDialog) gameOverDialog.refresh();
    },
  });
  gameOverDialog = new GameOverDialog({
    onRestart: () => {
      if (shopDialog) shopDialog.close();
      requestWeaponSelection(() => {
        if (gameOverDialog.result) gameOverDialog.show(gameOverDialog.result);
      });
    },
    onOpenShop: () => shopDialog.show(),
    getTotalCoins: () => saveStore.data.coins,
    enemyData: data.enemies,
    progressionData: data.progression,
  });
  optionsDialog = new OptionsDialog({
    saveStore,
    audio,
    onChange: () => {
      if (shopDialog && shopDialog.isOpen) shopDialog.render();
      if (gameOverDialog) gameOverDialog.refresh();
    },
  });
}

/** Open the mandatory weapon choice for the next run. */
function requestWeaponSelection(onCancel = null) {
  if (!shop || !weaponSelectDialog) return;
  weaponSelectDialog.show(
    shop.getUnlockedWeaponChoices(),
    (choice) => {
      startGame(choice.id).catch(showError);
    },
    onCancel,
  );
}

/** Start a run with the weapon explicitly selected for this run. */
export async function startGame(startingWeapon = null) {
  const data = await loadData();
  ensureSharedUI(data);
  if (!startingWeapon) {
    requestWeaponSelection();
    return null;
  }

  if (menuScene) menuScene.hide();
  if (session) session.destroy();
  document.body.classList.add('in-run');
  const canvas = document.querySelector('#game-canvas');
  session = createSession({
    config: data.config,
    weaponData: data.weapons,
    startingWeapon,
    enemyData: data.enemies,
    progressionData: data.progression,
    waveData: data.waves,
    secondaryWeaponData: data.secondaryWeapons,
    audio,
    shop,
    saveStore,
    gameOverDialog,
    shopDialog,
    optionsDialog,
    weaponSelectDialog,
    canvas,
    onRunEnd: (result) => {
      document.body.classList.remove('in-run');
      if (menuScene) menuScene.show();
      gameOverDialog.show(result);
    },
  });
  session.engine.start();
  return session;
}

/** Show the initial menu without creating a run until START is selected. */
async function showInitialMenu() {
  const data = await loadData();
  ensureSharedUI(data);
  document.body.classList.remove('in-run');
  mainMenuDialog = new MainMenuDialog({
    onStart: () => {
      requestWeaponSelection(() => {
        if (mainMenuDialog) {
          mainMenuDialog.show();
          if (menuScene) menuScene.show();
        }
      });
    },
    onShop: () => shopDialog.show(),
    onOptions: () => optionsDialog.show(),
  });
  mainMenuDialog.show();
  if (menuScene) menuScene.show();
}

showInitialMenu().catch(showError);

// Wire up the bottom action bar buttons.
// A delegated listener gives every button (including keyboard activation and
// dynamically created dialog buttons) the metallic UI clink.
document.addEventListener('click', (event) => {
  if (audio && event.target instanceof Element && event.target.closest('button')) {
    audio.play('uiClick');
  }
});
const forgeOpenBtn = document.querySelector('#forge-open');
const optionsOpenBtn = document.querySelector('#options-open');
if (forgeOpenBtn) forgeOpenBtn.addEventListener('click', () => {
  if (session && session.forgeDialog) session.forgeDialog.show();
});
if (optionsOpenBtn) optionsOpenBtn.addEventListener('click', () => {
  if (optionsDialog) optionsDialog.show();
});
