# 🔐 MiniEscape - Système d'Escape Game Local

Un site web local complet et immersif pour animer des sessions d'Escape Game avec synchronisation en temps réel (WebSockets) entre l'écran des **Joueurs** et le tableau de bord du **Maître du Jeu (Admin)**.

---

## 🚀 Démarrage Rapide

### Option 1 : Double-clic (Recommandé sous Windows)
Double-cliquez simplement sur le fichier **`start.bat`**.  
Il démarrera automatiquement le serveur local et ouvrira dans votre navigateur :
- **L'écran Joueur :** `http://localhost:3000`
- **Le panneau Admin :** `http://localhost:3000/admin.html`

### Option 2 : En ligne de commande
```bash
npm start
```
Puis accédez à `http://localhost:3000` et `http://localhost:3000/admin.html`.

---

## 📱 Utilisation Multi-Écrans / Tablettes

Le serveur est accessible sur votre réseau local Wi-Fi.  
Sur la page Admin, une barre supérieure vous indique l'adresse IP locale directe (ex: `http://192.168.1.42:3000`) avec un bouton pour copier le lien :
- **Sur l'écran ou la TV de la salle :** Ouvrez `http://192.168.1.42:3000` en plein écran (touche F11 ou bouton dédié).
- **Sur votre smartphone / PC Maître du Jeu :** Ouvrez `http://192.168.1.42:3000/admin.html`.

---

## 🎮 Fonctionnalités

### 1. ⚙️ Page Administrateur (`/admin.html`)
- **Contrôle du chronomètre :**
  - Démarrer / Mettre en pause / Réinitialiser.
  - Ajustements instantanés : `+1 min`, `+5 min`, `-1 min`, `-5 min`.
  - Réglage de la durée initiale (ex : 60 minutes).
- **Options de la partie :**
  - **Pénalité par code faux :** Nombre de minutes retirées instantanément lors d'une mauvaise saisie.
  - **Ordre séquentiel (Facultatif) :** Activez cette option pour forcer les joueurs à résoudre le code #1 avant le code #2. Si un joueur tente un code hors séquence, il est pénalisé. Si l'option est désactivée, les codes sont validés dans n'importe quel ordre.
  - Réorganisation facile de l'ordre des codes avec les flèches `▲` et `▼`.
  - Nombre de cases affichées sur le digicode (4, 5, 6, 8 chiffres).
- **Gestion des codes & énigmes :**
  - Ajout / modification / suppression de codes.
  - **Option Code uniquement à la voix :** Le code ne fonctionnera **qu'à l'oral**. Si un joueur tente de le taper au clavier ou sur le digicode, l'écran ne réagit pas, n'affiche aucune erreur, ne retire aucun temps et ne donne **aucune indication**.
  - **Récompense personnalisable :**
    - 📝 **Texte seul :** Message, énigme suivante ou indice.
    - 🖼️ **Image seule :** Téléversement direct d'une image (plan, photo, clé visuelle).
    - 📝+🖼️ **Les deux (Texte et Image)**.
  - **Bouton de secours MJ :** Le maître du jeu peut valider manuellement un code ou déclencher à distance la validation vocale en 1 clic.
- **Journal d'activité en temps réel :** Historique en direct de toutes les tentatives, pénalités et déblocages.

---

### 2. 🖥️ Page Principale Joueur (`/index.html`)
- **Ambiance Escape Game :** Design sombre, futuriste et immersif.
- **Grand chronomètre numérique :**
  - Changement de couleur dynamique (orange à moins de 5 min, rouge clignotant à moins de 1 min).
  - Alerte sonore et flash d'erreur avec badge animé `-X MIN` en cas de mauvais code.
- **Digicode tactile & Clavier :**
  - Pavé virtuel sur l'écran (0 à 9, correction, validation).
  - Prise en charge directe du clavier physique (pavé numérique, Entrée, Retour arrière).
- **Reconnaissance vocale discrète :**
  - Écoute en arrière-plan via l'API Web Speech du navigateur.
  - Détection automatique des mots de passe oraux sans perturber l'interface des joueurs.
- **Fenêtre de récompense :**
  - Affichage grand format du texte et/ou de l'image débloquée.
- **Tiroir des indices :** Bouton "📂 Indices débloqués" permettant aux joueurs de reconsulter à tout moment les messages et images déjà découverts.
- **Fin de partie :** Écrans dédiés "Mission Accomplie" et "Temps Écoulé".
- **Boutons de confort :** Plein écran et activation/désactivation des effets sonores.

---

## 🏗️ Architecture Technique

```
MiniEscape/
├── data/
│   ├── game-state.json        # Sauvegarde persistante de la partie et des énigmes
│   └── uploads/               # Images d'indices téléversées par le MJ
├── public/
│   ├── admin.html             # Tableau de bord Maître du Jeu
│   ├── index.html             # Interface plein écran Joueur (digicode + timer)
│   ├── css/ & js/             # Styles et scripts client (WebSocket, Web Speech API)
│   └── sounds/                # Effets sonores (bip, alerte temps, victoire)
├── package.json               # Dépendances Node.js (express, ws, multer)
├── server.js                  # Serveur HTTP Express + serveur WebSocket temps réel
├── start.bat                  # Script de démarrage rapide Windows 1-clic
└── voice-listener.ps1         # Pont vocal natif Windows System.Speech (fr-FR)
```

---

## 🔍 Validation & Tests Effectués

| Test | Résultat | Notes |
|---|---|---|
| `node --check server.js` | ✅ Validé | Syntaxe JavaScript conforme sans erreur |
| Dépendances npm | ✅ Présentes | Express, WS, Multer installés dans `node_modules` |
| Script PowerShell vocal | ✅ Validé | Compatible Windows 10/11 avec pack vocal fr-FR |

---

## ⚠️ Points d'Attention & Limitations

1. **Reconnaissance Vocale** :
   - Côté navigateur : L'API `webkitSpeechRecognition` nécessite un navigateur Chromium (Chrome / Edge) et un contexte `localhost` ou `HTTPS` pour autoriser le micro.
   - Côté serveur (`voice-listener.ps1`) : Nécessite que la langue de reconnaissance vocale Windows française soit installée dans les paramètres Windows.
2. **Ports réseau** : Le port 3000 doit être autorisé sur le pare-feu Windows local pour permettre aux smartphones / tablettes sur le même Wi-Fi d'accéder à l'écran Joueur ou MJ.

---

## 🤖 Guide de Reprise pour une IA

Si vous êtes une IA chargée de poursuivre le développement :
1. **Intégration d'objets connectés (IoT / Relais physiques)** :
   - Ajouter dans `server.js` un module MQTT ou des requêtes HTTP webhook (ex: vers un ESP32 ou Shelly) déclenchées lors de la résolution d'un code pour ouvrir un coffre magnétique ou allumer une lampe.
2. **Mode Multi-Salles (Multi-Room)** :
   - Actuellement, l'état global dans `server.js` gère une seule salle à la fois. Pour supporter plusieurs salles simultanées, mapper les sessions par `roomId`.
3. **Indices progressifs programmés** :
   - Ajouter dans l'interface admin un programmateur d'indices qui envoie automatiquement un message sur l'écran joueur si aucun code n'a été trouvé après X minutes.

