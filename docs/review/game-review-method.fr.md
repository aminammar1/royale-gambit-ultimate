---
title: "Méthode d'analyse des parties"
subtitle: "Classes de coups, précision et classement de partie"
project: "Royale Gambit Ultimate"
kind: "Document technique"
docid: "RGU-TD-REVIEW-FR"
version: "3.0"
method: "fit-v3"
date: "15 décembre 2026"
status: "En vigueur : conforme au code de la branche main"
audience: "Les joueurs qui veulent comprendre une note ; les contributeurs qui améliorent la méthode"
lang: fr
---

# Historique du document

| Version | Date | Méthode | Modification |
|-------|---------|-------|------------------------------|
| 1.0 | 2026-12-08 | `fit-v1` | Première rédaction : précision ajustée sur 127 parties de quatre joueurs. |
| 2.0 | 2026-12-08 | `fit-v2` | 828 parties de 18 joueurs, chaque joueur mis de côté à tour de rôle ; le classement de partie ; les phases et l'ouverture. |
| 2.1 | 2026-12-11 | `fit-v3` | La courbe de précision d'un coup suit le classement du joueur (Markdown seulement ; le PDF est resté en 2.0). |
| 3.0 | 2026-12-15 | `fit-v3` | PDF reconstruit à partir du Markdown par un script ; document réorganisé en manuel ; guide du contributeur, problèmes ouverts et références ajoutés ; derniers chiffres de `fit-v2` corrigés ; un coup de pion peut être Brilliant, comme dans le code ; version française. |

Ce document est la traduction de `docs/review/game-review-method.md`, qui fait foi. Le PDF est produit à partir du Markdown (section 9.7) : les deux ne peuvent pas diverger. Les deux versions sont modifiées ensemble.

# À propos de ce document

L'analyse d'une partie prend une partie terminée et rend, pour chaque joueur :

- une **classe** pour chaque coup, de Brilliant à Blunder ;
- une **précision** entre 0 et 100, pour la partie entière et pour chaque phase ;
- un **classement de partie** estimé ;
- les **moments clés** de la partie, avec le coup que le moteur préférait.

Ce document explique comment chacun de ces nombres est calculé, avec les formules du code, et comment les constantes de ces formules ont été trouvées. Les sections 1 à 7 décrivent la méthode. La section 8 raconte son étalonnage, y compris les essais qui ont échoué. La section 9 est un guide pour qui veut la modifier : où est le code, comment tester et mesurer une modification, comment la livrer. La section 10 liste ce qui reste imprécis ou ouvert.

Les noms des classes (Brilliant, Great, Best, Excellent, Good, Book, Forced, Inaccuracy, Mistake, Miss, Blunder) sont ceux que l'application affiche ; ils restent en anglais ici.

L'analyse est **déterministe**. Avec les mêmes lignes du moteur, elle rend les mêmes classes et les mêmes notes, à la dernière décimale près. Les cas de référence de `contracts/fixtures/review/cases.json` y tiennent les deux copies du code.

**Conventions.**

| Symbole | Signification |
|----------|---------------------|
| $\mathit{cp}$ | Une évaluation du moteur en centipions (centièmes de pion), du point de vue des **Blancs**. |
| $W(\mathit{cp})$ | Le pourcentage de gain des Blancs pour une évaluation, de 0 à 100 (section 3). |
| $w_{\text{avant}}, w_{\text{après}}, w_{\text{second}}$ | Le pourcentage de gain **du joueur qui joue le coup** avant le coup, après le coup, et après le deuxième meilleur coup du moteur. |
| $\ell$ | La perte d'un coup : les points de pourcentage de gain qu'il a cédés. |
| $A(\ell)$ | La précision d'un coup, de 0 à 100 (section 5.1). |
| $R$, $R_{\text{adv}}$ | Le classement du joueur et celui de l'adversaire, lus dans les balises `WhiteElo` et `BlackElo` de la partie. |
| demi-coup | Un coup d'un seul camp (*ply*). Une partie de $n$ demi-coups compte $n + 1$ positions. |

Tous les pourcentages de gain sont sur une échelle de 0 à 100, et « points » désigne toujours des points de cette échelle, jamais des pions.

# 1. La méthode en un coup d'œil

L'analyse suit sept étapes. Chacune a une implémentation dans le service `review` (Python) et une copie dans l'application de bureau (TypeScript) ; les deux restent identiques (section 9.1).

| Étape | Ce qu'elle donne | Service (`services/review/src/service/`) | Application (`apps/desktop/src/`) |
|--------|--------|------------|------------|
| 1. Chercher chaque position | Deux lignes du moteur par position | `worker.py` | `features/review/localReview.ts`, `features/analysis/useLiveReview.ts` |
| 2. Noter chaque position | Une note des Blancs bornée ; nulles et mats selon la règle | `grading.py` : `position_score`, `score_cp` | `chess/grading.ts` : `positionScore`, `scoreCp` |
| 3. Des notes au % de gain | $W$ pour chaque position | `grading.py` : `win_pct` | `chess/grading.ts` : `winPct` |
| 4. Classer chaque coup | Forced … Blunder | `grading.py` : `grade` | `chess/grading.ts` : `grade` |
| 5. Précision | Par coup, par partie, par phase | `grading.py` : `move_accuracy`, `side_accuracies` | `chess/grading.ts` : `moveAccuracy`, `sideAccuracies` |
| 6. Classement de partie | Un classement estimé par camp | `grading.py` : `game_rating` | `chess/grading.ts` : `gameRating` |
| 7. Synthèse | Ouverture, phases, moments clés | `grading.py` : `summarize`, `opening_of`, `phase` | `chess/grading.ts` : `summarize`, `phase` |

Les constantes des étapes 5 et 6 viennent de `calibration.json` (section 8). La pente $k$ du pourcentage de gain et tous les seuils de l'étape 4 sont écrits dans le code (annexe).

# 2. La recherche des positions

Une partie de $n$ demi-coups compte $n + 1$ positions : le départ, puis la position après chaque coup. L'analyse interroge le moteur une fois sur chacune.

| Réglage | Valeur | Pourquoi |
|-----|------|------------|
| Moteur | Stockfish 19 [1], via le service `analysis` | Le moteur libre le plus fort. |
| Profondeur | 18 demi-coups | Assez pour voir la plupart des tactiques qui décident une partie de club, assez rapide pour analyser une partie de 40 coups en une trentaine de secondes. |
| Lignes par position | 2 (MultiPV 2) | La deuxième ligne dit si le meilleur coup était le seul bon. |
| Point de vue | Celui des Blancs, pour toutes les notes | Une seule convention de signe, du moteur à l'écran. |

Les positions partent par lots de dix, dans l'ordre de la partie. Dès que les positions avant et après un coup sont connues, le coup est classé et affiché : c'est pourquoi l'analyse se remplit dès le premier coup pendant que le moteur travaille encore.

## 2.1 Où l'analyse s'exécute

La même méthode tourne à trois endroits :

- **Le service `review`**, pour la page Review. Ses analyses sont enregistrées ; les fiches de la Library et le Profile les lisent. C'est l'analyse qui fait foi.
- **La précision en direct de la page Analysis**, sur le Stockfish fourni avec l'application et avec la copie TypeScript des calculs (`apps/desktop/src/chess/grading.ts`). Elle analyse une partie au fil des coups joués ou collés, et fonctionne hors ligne.
- **La page Review sur cet ordinateur**, quand le serveur d'analyse est injoignable : le Stockfish de l'application et la même copie TypeScript. Cette analyse est affichée mais pas enregistrée.

Les trois utilisent les réglages ci-dessus, avec un fil d'exécution et 64 Mo de table de hachage, et les deux copies des calculs passent les mêmes cas de référence. Les nombres diffèrent pourtant un peu entre le serveur et l'application : à profondeur fixe, la réponse de Stockfish dépend de ce que sa mémoire garde des recherches précédentes, et le serveur répartit une partie sur plusieurs processus du moteur. Sur deux parties mesurées en décembre 2026, les précisions différaient de 0,1 à 1,3 point et environ neuf coups sur dix gardaient leur classe (`docs/ENGINE.md`, « How the local and server reviews compare »).

## 2.2 La note d'une position

Une évaluation du moteur est soit une valeur en centipions $\mathit{cp}$, soit un mat forcé en $m$ coups. Avant tout calcul :

- un mat pour les Blancs vaut $\mathit{cp} = +1000$, un mat pour les Noirs $\mathit{cp} = -1000$ ;
- toute valeur en centipions est bornée à $[-1000, +1000]$ ;
- une position terminée par une règle est notée selon la règle, quoi qu'en dise le moteur : le mat vaut $\pm 1000$ ; le pat, le matériel insuffisant, la quintuple répétition et la règle des 75 coups valent $0$ [6]. Une triple répétition ou une nulle des 50 coups ne compte qu'à la dernière position d'une partie nulle, car un joueur peut la réclamer sans y être obligé.

# 3. D'une note aux chances de gain

Une note de +1,20 ne dit pas quelle chance un joueur a de gagner. L'écart entre +0,20 et +1,20 compte beaucoup ; celui entre +8,20 et +9,20 presque pas. L'analyse transforme donc chaque note en **pourcentage de gain**, la chance que les Blancs marquent le point, par une courbe logistique :

$$
W(\mathit{cp}) = \frac{100}{1 + e^{-k \cdot \mathit{cp}}}, \qquad k = \text{0,00368208}
$$

$W$ vaut 50 dans une position égale et tend vers 0 ou 100 quand l'avantage grandit ; $k$ règle la vitesse. Cette forme logistique est celle que le système Elo utilise pour passer d'un écart de classement à un score attendu [5]. Cette valeur de $k$ a été ajustée sur des parties humaines classées, pour que $W$ suive la fréquence à laquelle les joueurs gagnent réellement à partir d'une note.

| Note des Blancs | $W$ (% de gain des Blancs) |
|---|---|
| 0,00 | 50,0 |
| +0,50 | 54,6 |
| +1,00 | 59,1 |
| +3,00 | 75,1 |
| mat, ou +10,00 | 97,5 |

La suite de l'analyse travaille sur le pourcentage de gain **du joueur qui joue le coup** : $W$ quand les Blancs jouent, $100 - W$ quand les Noirs jouent. Pour chaque coup, elle calcule :

- $w_{\text{avant}}$ : le % de gain du joueur dans la position avant le coup, d'après la première ligne du moteur ;
- $w_{\text{après}}$ : son % de gain dans la position après le coup ;
- $w_{\text{second}}$ : son % de gain s'il avait joué le deuxième meilleur coup du moteur (aucun quand le coup était le seul légal) ;
- la **perte**, $\ell = \max(0,\; w_{\text{avant}} - w_{\text{après}})$ : la part de ses chances de gain que le coup a cédée.

La perte est le cœur de l'analyse. Un coup qui garde toutes les chances de la position a $\ell = 0$ ; un coup qui gâche une partie gagnée a une perte de 50 ou plus.

# 4. La classe d'un coup

Les règles sont examinées dans cet ordre ; la première qui s'applique décide, sauf quand une règle dit qu'elle relève ou abaisse une classe déjà trouvée. Code : `grade` dans `grading.py` et dans `grading.ts`.

## 4.1 Forced et Book

1. **Forced :** le coup était le seul coup légal.
2. **Book :** la position après le coup est une des positions de la table des ouvertures, une table du domaine public (CC0) d'environ 3 900 lignes d'ouverture nommées [7]. Une position par laquelle passe une ligne nommée compte, autant que celle où elle aboutit. Chaque coup précédent doit aussi avoir été Book, et la perte doit être inférieure à 10. Le premier coup hors de la table met fin au livre pour le reste de la partie, et un piège de la table compte quand même contre le joueur qui y tombe.

## 4.2 Best et les tranches de perte

3. **Best :** le coup est le premier choix du moteur, ou sa perte est nulle.
4. Sinon, la perte décide :

| Perte $\ell$ (points de % de gain) | Classe |
|---|---|
| $\ell \le 2$ | Excellent |
| $2 < \ell \le 5$ | Good |
| $5 < \ell < 10$ | Inaccuracy |
| $10 \le \ell < 20$ | Mistake |
| $\ell \ge 20$ | Blunder |

Les tranches sont larges là où cela compte pour un joueur. Deux points représentent environ un cinquième de pion dans une position égale : un coup dans cette marge vaut le meilleur en pratique. Vingt points séparent un gain probable d'une nulle probable, ou une nulle d'une défaite probable.

## 4.3 Les mats

Un mat forcé n'est pas une valeur en centipions ; les tranches seules le jugeraient mal. Deux règles s'en chargent, et la pire des deux classes, celle de la tranche et celle de la règle, est retenue :

5. **Un mat perdu.** Le joueur avait un mat forcé avant le coup et n'en a plus après (sans venir de mater). La classe dépend de ce qui reste : encore +10,00 ou plus, au moins Inaccuracy ; à partir de +7,00, au moins Mistake ; moins, Blunder.
6. **Un mat concédé.** La position d'avant était une note ordinaire et l'adversaire a maintenant un mat forcé. Sauf si le joueur était déjà perdu (à −10,00 ou pire : Inaccuracy ; à partir de −7,00 : Mistake), c'est un Blunder.

## 4.4 Miss

7. **Miss :** le dernier coup de l'adversaire était un Mistake, un Blunder ou un Miss, et ce coup perd 10 points ou plus. Le joueur a reçu une occasion et ne l'a pas saisie. Une exception : un Blunder qui laisse le joueur sous 50 % reste un Blunder, car il a fait pire que manquer une occasion.

## 4.5 Great et Brilliant

Ces deux classes relèvent un coup Best ou Excellent ; Brilliant est examiné en premier.

8. **Great : le seul bon coup.** Le deuxième meilleur coup aurait été bien pire, et le coup joué garde la partie en vie :

$$
w_{\text{avant}} - w_{\text{second}} \ge 10, \qquad w_{\text{second}} \le 50, \qquad w_{\text{après}} \ge 30,
$$

et le coup n'est pas une reprise sur la case où l'adversaire vient de prendre (reprendre est le coup évident, pas une trouvaille).

9. **Brilliant : un sacrifice correct.** Le coup cède volontairement du matériel et la position tient :

$$
w_{\text{après}} \ge 50, \qquad w_{\text{second}} < 90 .
$$

La seconde condition écarte les sacrifices d'un joueur qui gagnait de toute façon. Un coup de roi, le roque et une promotion ne sont jamais Brilliant. Un coup de pion peut l'être, mais seulement selon le second type ci-dessous, quand il laisse une pièce en prise. Un sacrifice est de l'un de deux types :

- **Accepté** (`_sacrifice`, `sacrifice`). Le coup n'est pas un coup de pion. La réponse du moteur prend aussitôt la pièce jouée, et sur le coup et les quatre coups suivants de la ligne du moteur, le bilan matériel du joueur (pion 1, cavalier 3, fou 3, tour 5, dame 9 ; le sien moins celui de l'adversaire) baisse d'au moins 2 et reste aussi bas à la fin de la ligne. L'adversaire gagne le matériel et la position reste favorable au joueur.
- **Laissé en prise** (`_left_to_take`, `leftToTake`). Le coup est le premier choix du moteur, la partie est encore ouverte ($w_{\text{avant}} < 80$, $w_{\text{après}} \ge 55$), et après le coup une pièce du joueur (pas un pion) qui était à l'abri peut être prise par une pièce de moindre valeur ou gratuitement, et elle vaut au moins 2 de plus que ce que le coup lui-même a pris. La ligne du moteur refuse l'offre, car l'accepter perd ; le sacrifice est dans l'offre.

Le second type compte le plus en pratique : un bon sacrifice est en général un sacrifice que l'adversaire doit refuser, si bien que la ligne du moteur ne montre jamais le matériel changer de mains. Sur 64 parties rapides et blitz d'un joueur à 1500, les deux règles trouvent 5 coups Brilliant, environ un toutes les treize parties, chacun une vraie offre de matériel (un sacrifice de qualité en h5 suivi d'un échec du fou en h7, un cavalier sacrifié en f7, un cavalier laissé au roi en h3). Sans les garde-fous ci-dessus, les mêmes parties en donnaient 21, dont la moitié de coups de roi, de promotions et de finales nulles.

## 4.6 Les moments clés

Chaque Brilliant, Great, Miss, Mistake et Blunder est un moment clé. Chacun est montré avec le meilleur coup du moteur, sa note, et la note avant et après le coup joué. Il n'y a pas de commentaire rédigé.

# 5. La précision

## 5.1 La précision d'un coup

La précision transforme la perte en une note sur 100 qui baisse vite pour les premiers points perdus et lentement ensuite (`move_accuracy`, `moveAccuracy`) :

$$
A(\ell) =
\begin{cases}
100 & \text{si } \ell = 0 \\
\operatorname{clamp}_{[0,\,100]}\!\left(a \cdot e^{-b(R)\,\ell} + c(R)\right) & \text{sinon}
\end{cases}
$$

Depuis `fit-v3`, $b$ et $c$ dépendent du classement $R$ du joueur :

$$
b(R) = b \cdot \max\!\left(\text{0,2};\ 1 + s_b \tfrac{R - 1500}{1000}\right), \qquad
c(R) = c \cdot \max\!\left(0;\ 1 + s_c \tfrac{R - 1500}{1000}\right)
$$

Sans classement (une position collée, une partie non classée), la courbe de 1500 sert. Avec les constantes en vigueur (section 8.6) :

| Perte $\ell$ | 0 | 2 | 5 | 10 | 20 | 40 |
|---|---|---|---|---|---|---|
| $A$ à 800 | 100 | 87,8 | 70,5 | 50,3 | 29,2 | 17,2 |
| $A$ à 1500, ou sans classement | 100 | 90,4 | 71,5 | 50,5 | 30,4 | 20,7 |
| $A$ à 2400 | 100 | 93,9 | 73,1 | 51,5 | 33,1 | 25,8 |

La forme exponentielle est voulue. Le pas entre un coup parfait et un coup un peu moins bon est celui qui sépare un jeu fort d'un bon jeu : il doit coûter le plus. Au-delà d'une certaine perte, la position a changé de toute façon, et perdre davantage en dit peu de plus sur le joueur.

## 5.2 La précision d'une partie

La précision d'une partie n'est pas la simple moyenne de ses coups. Deux corrections s'appliquent (`side_accuracies`, `sideAccuracies`).

**Les passages calmes comptent moins, les passages tendus davantage.** Dans une position morte, presque chaque coup garde l'équilibre ; une longue période calme gonflerait la moyenne. Chaque coup est pondéré par l'agitation de la partie autour de lui. Avec $P$ le nombre de positions et la taille de fenêtre

$$
s = \operatorname{clamp}\!\left(\left\lfloor \tfrac{P - 1}{10} \right\rfloor;\; 2;\; 8\right),
$$

l'analyse fait glisser une fenêtre de $s$ positions le long de la série des % de gain des Blancs ($W_0$ le départ, $W_{i+1}$ la position après le coup $i$). Le poids du coup $i$ est l'écart type (de population) de la fenêtre qui se termine à la position qui le suit, borné entre 0,5 et 12 :

$$
v_i = \operatorname{clamp}_{[\text{0,5};\;12]}\!\left(\sigma\big(W_{j},\dots,W_{j+s-1}\big)\right), \qquad j = \max(0;\; i - s + 2).
$$

Les premiers coups, qui n'ont pas de fenêtre complète derrière eux, prennent le poids de la première fenêtre ($j = 0$). La moyenne pondérée par la volatilité des coups d'un joueur est alors

$$
M_{\text{pondérée}} = \frac{\sum_i v_i A_i}{\sum_i v_i}.
$$

**Un seul mauvais coup doit se voir.** Une moyenne arithmétique laisse trente bons coups cacher un Blunder. Une moyenne harmonique non : une seule valeur basse la tire fortement vers le bas. Sur les $m$ coups du joueur (chaque précision au moins égale à 1, pour ne jamais diviser par zéro),

$$
M_{\text{harmonique}} = \frac{m}{\sum_i 1 / \max(1, A_i)}.
$$

La précision de la partie mélange les deux :

$$
\text{Précision} = w \cdot M_{\text{pondérée}} + (1 - w) \cdot M_{\text{harmonique}}.
$$

Avec les constantes en vigueur, $w = \text{0,19}$ : environ un cinquième de la moyenne pondérée et quatre cinquièmes de la moyenne harmonique. Elle est affichée avec une décimale. Un joueur qui n'a joué aucun coup (une partie finie avant son premier tour) n'a pas de précision.

## 5.3 Les phases et l'ouverture

Chaque coup est placé dans une phase d'après la position qui le précède, en comptant les dames, tours, fous et cavaliers des deux camps (`phase`) :

- **finale** dès qu'il en reste 6 ou moins ;
- **ouverture** pendant les 10 premiers coups, tant qu'il en reste plus de 10 ;
- **milieu de partie** entre les deux.

La précision d'un joueur dans une phase est la moyenne simple de ses précisions de coup dans cette phase, avec une décimale ; une phase que la partie n'a pas atteinte n'en a pas. La moyenne simple sert ici, pas le mélange de la section 5.2, car une phase ne compte souvent qu'une poignée de coups, trop peu pour qu'une fenêtre ou une moyenne harmonique dise grand-chose.

L'ouverture annoncée par l'analyse est la position nommée la plus profonde de la table des ouvertures que la partie atteint dans ses 40 premiers coups (`opening_of`).

# 6. Le classement de partie

Le classement de partie dit avec quelle force un joueur a joué cette partie, sous forme de classement. Une première idée serait de le lire dans la seule précision, mais la précision suit mal la force : sur les parties d'étalonnage, la corrélation entre la précision d'un joueur et son classement est de 0,14. La raison est l'adversaire. Un joueur à 1500 face à des joueurs à 1500 et un joueur à 2900 face à des joueurs à 2900 voient des positions de même difficulté pour eux, et obtiennent des notes semblables.

Le classement de partie part donc de ce que la partie elle-même dit : la force de l'adversaire, et de combien le joueur a mieux ou moins bien joué que lui. Avec $R_{\text{adv}}$ le classement de l'adversaire à ce moment et les deux précisions de la partie (`game_rating`, `gameRating`) :

$$
R_{\text{partie}} = r_0 + r_1 \cdot R_{\text{adv}} + r_2 \cdot (\text{Précision} - \text{Précision}_{\text{adv}}),
$$

arrondi à 50 près et maintenu entre 100 et 3200. Un joueur qui a égalé son adversaire coup pour coup est classé près de l'adversaire ; chaque point de précision au-dessus de lui ajoute environ $r_2 \approx \text{9,9}$ points de classement. Quand la partie ne porte pas le classement de l'adversaire, il n'y a pas de classement de partie, et la page dit pourquoi. Il est présenté comme une estimation : une partie est un petit échantillon, et la section 8 donne l'écart à chaque niveau.

# 7. Un exemple détaillé

Un joueur classé 1500 a les Blancs à +0,50 et joue un coup après lequel le moteur annonce −1,20.

- Avant : $W(+50) = \text{54,6}$, le % de gain des Blancs.
- Après : $W(-120) = \text{39,1}$.
- Perte : $\ell = \text{54,6} - \text{39,1} = \text{15,5}$ points (15,46 avant arrondi), entre 10 et 20 : un **Mistake**.
- Précision du coup à 1500, ou sans classement : $A(\text{15,46}) = \text{87,39} \cdot e^{-\text{0,1031} \times \text{15,46}} + \text{19,33} = \text{37,1}$.

Si la deuxième ligne du moteur avait donné −3,00 pour les Blancs ($W = \text{24,9}$) pendant que la meilleure gardait +0,50, le meilleur coup aurait été le seul bon : $\text{54,6} - \text{24,9} = \text{29,7} \ge 10$, $w_{\text{second}} = \text{24,9} \le 50$ et $w_{\text{après}} = \text{54,6} \ge 30$. Le jouer aurait valu un **Great**.

# 8. L'étalonnage : comment les constantes ont été trouvées

Les constantes $a$, $b$, $c$, $w$, $s_b$, $s_c$ et $r_0$, $r_1$, $r_2$ sont ajustées sur des parties réelles, ni choisies à la main ni reprises d'ailleurs. Cette section raconte comment, y compris le premier essai et ce qui n'allait pas, car les erreurs ont autant appris que l'ajustement.

## 8.1 Les données et la cible

Le script `services/review/scripts/calibrate.py` lit des archives publiques de parties classées en rapide, blitz et par correspondance, et garde celles qui portent une **précision de référence** pour chaque camp, calculée par un tiers dont la méthode n'est pas publiée. Cette référence est la cible : l'ajustement rapproche notre précision de la sienne autant qu'il le peut. Le bullet est écarté : à cette cadence, la pendule décide plus que les coups.

Le script cherche ensuite chaque position de chaque partie exactement comme le fait une analyse (même moteur, profondeur 18, deux lignes), pour que l'ajustement voie les nombres qu'une analyse verrait. Les positions cherchées sont gardées dans un fichier cache : essayer une nouvelle formule sur les mêmes parties ne coûte aucun temps de moteur.

Les constantes de précision sont trouvées par moindres carrés pondérés (`scipy.optimize.least_squares`) sur l'écart entre notre précision et la référence, sur chaque camp de chaque partie. La droite du classement de partie est une régression linéaire pondérée du classement de chaque camp à ce moment sur le classement de l'adversaire et l'écart de précision.

## 8.2 Le premier ajustement (`fit-v1`), et ce qui n'allait pas

La première version ajustait 127 parties de quatre joueurs, partagées au hasard en 80 % pour l'ajustement et 20 % mis de côté. Elle annonçait 3,12 points d'erreur de précision sur les parties mises de côté, et 622 points de classement pour un classement de partie lu dans la seule précision, trop loin pour être affiché.

Deux autres formes ont été essayées sur ces parties et écartées : ajuster aussi la pente $k$ de la courbe de % de gain ne baissait l'erreur que de 0,1 point, et retirer les coups Book de la précision l'aggravait de 0,3 point.

Un examen plus attentif a montré deux problèmes :

- **Les parties mises de côté n'étaient pas de nouveaux joueurs.** Un partage au hasard par partie met des parties du même joueur des deux côtés : le test mesure alors à quel point l'ajustement connaît ce joueur, pas comment il noterait un inconnu. Partager par joueur a fait passer l'erreur de précision de 3,1 à environ 4,3 points.
- **Les joueurs se trouvaient à deux niveaux.** Presque toutes les parties venaient d'un joueur proche de 1500 ou de joueurs entre 2400 et 3000. Un ajustement peut alors être juste aux deux niveaux et faux partout entre les deux, et l'erreur moyenne le cache.

## 8.3 Ce qui a changé pour `fit-v2`

Trois changements répondent à ces problèmes, et le classement de partie de la section 6 est né du même travail.

1. **Des joueurs à tous les niveaux.** Les parties viennent de 18 joueurs choisis pour couvrir toute l'échelle : joueurs occasionnels sous 1000, joueurs de club, maîtres nationaux et internationaux, et les meilleurs joueurs du monde. Chacun donne une trentaine de parties récentes ; un joueur de club proche de 1500 en donne 300.
2. **Chaque niveau pèse autant.** Les joueurs sont répartis en sept tranches de classement (moins de 800, 800–1199, 1200–1599, 1600–1999, 2000–2399, 2400–2799, 2800 et plus). Chaque camp d'une partie est pondéré par l'inverse du nombre de camps de sa tranche, pour qu'une tranche riche en parties ne décide pas de l'ajustement à la place des autres.
3. **Chaque joueur est mis de côté à son tour.** L'ajustement est refait une fois par joueur, sans aucune de ses parties, et mesuré sur ses parties. Les erreurs annoncées sont celles-ci : l'écart de l'analyse pour un joueur qu'elle n'a jamais vu. Une partie entre deux de ces joueurs compte une fois, et sort de l'ajustement dès que l'un des deux est celui mis de côté. Les constantes installées sont ensuite ajustées sur toutes les parties.

Deux formes de la droite de classement ont été comparées sur les mêmes ajustements : $r_1$ libre, et $r_1$ fixé à 1 (le classement de l'adversaire pris tel quel). Les deux s'écartaient de 153 points de classement en moyenne. La forme fixe faisait un peu mieux aux deux extrémités de l'échelle et moins bien au milieu, où se trouvent la plupart des joueurs : la forme libre a été gardée.

## 8.4 Les constantes de `fit-v2` et leurs erreurs (2026-12-08)

Ce sont les constantes que `fit-v3` a remplacées. Elles restent ici parce que la section 8.5 est mesurée par rapport à elles.

| Constante | Valeur de `fit-v2` |
|---|---|
| $a$, $b$, $c$ | 89,84 ; 0,0899 ; 16,60 (sans pente de classement) |
| $w$ | 0,21 |
| $r_0,\ r_1,\ r_2$ | 71,8 ; 0,959 ; 8,54 |
| Parties | 828 (1 656 camps, 18 joueurs classés de 173 à 3483 à l'époque) |
| Erreur de précision, chaque joueur mis de côté | 4,57 points par joueur et par partie (constantes de départ : 6,15) |
| Erreur du classement de partie, chaque joueur mis de côté | 153 points de classement |

Ce que `fit-v2` a montré :

- **Le classement de partie fonctionne.** Le lire dans le classement de l'adversaire et l'écart de précision a fait passer son erreur de 622 points (précision seule, `fit-v1`) à 153, pour des joueurs que l'ajustement n'avait jamais vus. $r_1$ est sorti à 0,96 : le classement de l'adversaire porte presque tout.
- **La précision est honnête, pas flatteuse.** 4,57 points, c'est plus que les 3,12 de `fit-v1`, parce que la mesure porte sur des joueurs jamais vus ; avec les constantes de départ, l'erreur est de 6,15.
- **Les joueurs forts sont notés de plus près.** L'erreur de précision passe d'environ 8 points sous 1200 à moins de 3 à partir de 2800. Les parties des joueurs plus faibles oscillent davantage, et une seule oscillation déplace la précision de référence plus que la nôtre.
- **La moyenne pondérée est revenue.** Avec des joueurs à tous les niveaux, $w$ est passé de 0 (dans `fit-v1`) à 0,21.
- **Le plafond à 3200 reste.** Environ un camp sur huit est classé au-dessus, aux cadences les plus rapides. Monter le plafond à 3500 a aggravé l'erreur (157), car la droite dépasse alors en haut.

## 8.5 `fit-v3` : la courbe suit le classement du joueur (2026-12-11)

Six modifications ont été essayées sur les mêmes 828 parties, chacune ajustée et mesurée avec chaque joueur mis de côté, comme ci-dessus (`scripts/experiments.py`, recherches en cache, sans temps de moteur). `fit-v2` réajusté dans les mêmes conditions donne 4,57, comme à la section 8.4 : les nombres se comparent directement.

| Modification | Erreur de précision | Gardée |
|---|---|---|
| Aucune (`fit-v2`) | 4,57 | |
| Pente $k$ du % de gain selon le classement moyen des deux joueurs | 4,53 | non |
| Pente $k$ du % de gain selon le classement du joueur | 4,53 | non |
| Coups Book notés 100 | 4,58 | non |
| Le second de deux Blunders de suite pèse moins | 4,57 | non (l'ajustement a remis le poids à 1) |
| $b$ selon le classement du joueur | 4,54 | non |
| **$b$ et $c$ selon le classement du joueur** | **4,20** | **oui** |

Une courbe de % de gain qui dépend du classement a à peine bougé l'erreur et a aggravé la tranche 800–1199 (9,18) : la courbe de % de gain reste la même pour tous. Faire suivre au classement du joueur la courbe de précision d'un coup a aidé, dès que son plancher $c$ a pu bouger lui aussi. L'ajustement donne à un joueur plus fort un peu plus pour la même perte et un plancher plus haut : la référence note les parties des joueurs forts plus généreusement qu'une seule courbe ne le peut. C'est ce que fait la référence, pas un principe des échecs ; c'est pourquoi c'est ajusté et non choisi.

## 8.6 Les constantes en vigueur (`fit-v3`)

| Constante | Valeur |
|---|---|
| $k$ (pente du % de gain, dans le code) | 0,00368208 |
| $a$ | 87,39 |
| $b$, $s_b$ | 0,1031 ; 0,179 |
| $c$, $s_c$ | 19,33 ; 0,332 |
| $w$ | 0,19 |
| $r_0,\ r_1,\ r_2$ | 67,7 ; 0,961 ; 9,94 |
| Parties | 828 (1 656 camps, 18 joueurs classés de 173 à 3483) |
| Erreur de précision, chaque joueur mis de côté | 4,20 points par joueur et par partie (`fit-v2` : 4,57) |
| Erreur du classement de partie, chaque joueur mis de côté | 157 points de classement (`fit-v2` : 153) |

Les valeurs en pleine précision sont dans `calibration.json` (section 9.2). Par tranche de classement, chaque joueur mis de côté (« avant » désigne `fit-v2`) :

| Tranche | Camps | Erreur de précision | Avant | Erreur du classement | Avant |
|---|---|---|---|---|---|
| moins de 800 | 91 | 6,52 | 7,27 | 151 | 149 |
| 800–1199 | 97 | 9,11 | 8,58 | 181 | 186 |
| 1200–1599 | 543 | 5,38 | 5,39 | 202 | 187 |
| 1600–1999 | 18 | 3,37 | 3,63 | 194 | 180 |
| 2000–2399 | 180 | 3,90 | 4,51 | 89 | 86 |
| 2400–2799 | 168 | 3,21 | 3,73 | 96 | 98 |
| 2800 et plus | 559 | 2,25 | 2,95 | 151 | 153 |

Ce que cela coûte : la tranche 800–1199 perd un demi-point, et le classement de partie perd 4 points en moyenne (il se lit dans l'écart de précision, qui suit maintenant les deux classements). Toutes les autres tranches sont plus proches.

Les erreurs s'entendent par joueur et par partie. Elles disent de combien une analyse peut s'écarter de la référence ; la moyenne sur de nombreuses parties est bien plus proche.

# 9. Travailler sur la méthode

Cette section s'adresse à un contributeur qui veut améliorer les formules. Elle ne suppose qu'un clone du dépôt, Docker, git et make ; Node et pnpm ne servent qu'aux vérifications de l'application.

## 9.1 Règles de base

- **Mesurer avant de garder.** Une modification n'est gardée que si l'erreur hors échantillon (section 8.3, point 3) baisse, en moyenne et sans grosse perte dans une tranche. Donnez l'erreur avant et après, en moyenne et par tranche.
- **Deux copies, un seul comportement.** Les calculs vivent dans `services/review/src/service/grading.py` et dans `apps/desktop/src/chess/grading.ts`. Une modification de l'un est faite dans l'autre, dans la même pull request ; les cas de référence (section 9.4) échouent quand les deux divergent.
- **Une nouvelle méthode porte un nouveau nom.** Chaque analyse enregistre la `method` qui l'a calculée. Un changement des formules ou des constantes reçoit un nouveau nom (`fit-v4`, …) dans `calibration.json`. Les analyses enregistrées gardent leurs lignes du moteur ; une analyse plus ancienne est donc recalculée par la méthode en vigueur la première fois qu'elle est lue, sans migration.
- **Les notes quittent le moteur du point de vue des Blancs, une seule fois.** Ne les tournez vers le joueur qu'à l'intérieur du code d'analyse, comme aujourd'hui.
- **Les règles des échecs ne sont jamais écrites à la main.** Utilisez python-chess [3] dans le service et chess.js [4] dans l'application.

## 9.2 Carte du code

| Quoi | Où |
|--------|------------|
| % de gain, classes, précision, classement de partie, phases, ouverture (service) | `services/review/src/service/grading.py` |
| Les mêmes calculs (application) | `apps/desktop/src/chess/grading.ts` |
| La tâche qui cherche et analyse une partie | `services/review/src/service/worker.py` |
| Les analyses d'un joueur résumées (Profile) | `services/review/src/service/stats.py` |
| La précision en direct de la page Analysis | `apps/desktop/src/features/analysis/useLiveReview.ts` |
| L'analyse sur cet ordinateur (serveur injoignable) | `apps/desktop/src/features/review/localReview.ts` |
| Les constantes : trois copies, gardées égales par des tests | `contracts/fixtures/review/calibration.json`, `services/review/src/service/data/calibration.json`, `apps/desktop/src/chess/review-calibration.json` |
| Les cas de référence | `contracts/fixtures/review/cases.json` |
| La parité de précision avec les constantes de départ (six parties) | `contracts/fixtures/review/accuracy-parity.json` |
| La table des ouvertures | `contracts/fixtures/openings/` (son `README.md` donne la source et la licence) |
| L'étalonnage | `services/review/scripts/calibrate.py` |
| Les expériences sur les parties en cache | `services/review/scripts/experiments.py` |
| Tests du service | `services/review/tests/test_grading.py`, `test_calibrate.py` |
| Tests de l'application | `apps/desktop/src/chess/grading.test.ts` |
| L'API | `contracts/openapi/review.yaml` |
| Réglages du moteur ; analyses locale et serveur comparées | `docs/ENGINE.md` |

## 9.3 Mise en place

1. Clonez le dépôt. Les services ne tournent que dans Docker : aucun Python n'est nécessaire sur la machine.
2. Procurez-vous le **cache d'étalonnage** : les recherches du moteur sur les 828 parties, un fichier JSON de 24 Mo gardé hors de git. Demandez-le au mainteneur, ou reconstruisez-le avec `calibrate.py` (section 9.5), ce qui coûte environ quatre heures de moteur (environ 3,5 parties par minute). Placez-le en `data/raw/review-calibration-cache.json`.
3. Construisez une fois l'image d'outillage du service, depuis la racine du dépôt :

```
docker build --target toolchain -t rg-toolchain/review services/review
```

## 9.4 Tester une modification

**Étape 1 : les vérifications.** Elles appliquent les formules aux cas de référence, aux parties de parité et aux tests unitaires, et gardent les copies des constantes égales.

```
make check-svc S=review                                      # le service
cd apps/desktop && pnpm vitest run src/chess/grading.test.ts  # la copie de l'application
```

Les cas de référence (`cases.json`) donnent les lignes du moteur de chaque position de huit courtes parties, et la classe et la précision que chaque coup doit obtenir. Ils utilisent les **constantes de départ** (méthode `default-v1`), pas les constantes ajustées : un réajustement ne les casse jamais, mais un changement de forme d'une formule ou d'une règle de classe, si. Chaque cas a une `note`. Quand une modification change un cas volontairement, mettez à jour ses valeurs attendues et dites pourquoi dans sa note. Quand vous ajoutez une règle, ajoutez un cas qui la montre. Les classes des cas sont décidées à la main d'après les règles, jamais recopiées depuis la sortie du code.

**Étape 2 : mesurer l'idée sur les parties en cache.** `scripts/experiments.py` ajuste une variante des formules et la mesure avec chaque joueur mis de côté, en moyenne et par tranche, sans moteur. Pour essayer une idée :

1. Ajoutez un nom de variante à la liste `choices` de `main`, et décrivez-la dans la docstring.
2. Implémentez-la dans la fonction `side_accuracies` du script (la précision d'une partie selon cette variante), et donnez à ses paramètres supplémentaires un point de départ dans `start_of`.
3. Lancez-la à côté de `bc-mover`, qui est `fit-v3` lui-même (`base` est `fit-v2`) :

```
docker run --rm -u $(id -u):$(id -g) -v $PWD/services/review:/src -w /src \
  -v $PWD/data/raw:/data:ro -e HOME=/tmp -e UV_CACHE_DIR=/tmp/uv \
  -e UV_PROJECT_ENVIRONMENT=/tmp/venv rg-toolchain/review \
  uv run python scripts/experiments.py \
  --cache /data/review-calibration-cache.json bc-mover ma-variante
```

Chaque variante imprime une ligne JSON avec son erreur hors échantillon moyenne, son erreur par tranche et ses paramètres ajustés. Sur le cache de décembre 2026, `base` donne 4,57 et `bc-mover` 4,20, les nombres de la section 8.5. Si vous obtenez autre chose, votre cache ou votre version du code diffère.

**Étape 3 : réajuster.** Quand une variante gagne, portez-la dans `grading.py` et `grading.ts`, puis réajustez toutes les constantes avec `calibrate.py` sur les seules parties en cache (`--cached` : ni archive ni moteur) :

```
docker run --rm -u $(id -u):$(id -g) -v $PWD/services/review:/src -w /src \
  -v $PWD/data/raw:/data -e HOME=/tmp -e UV_CACHE_DIR=/tmp/uv \
  -e UV_PROJECT_ENVIRONMENT=/tmp/venv rg-toolchain/review \
  uv run python scripts/calibrate.py --cached \
  --cache /data/review-calibration-cache.json --out /src/calibration.json \
  <les noms d'utilisateur listés dans calibration.json, sous fit.accounts>
```

**Étape 4 : livrer.** Avant d'ouvrir la pull request :

- [ ] Donnez un nouveau nom à la méthode dans le nouveau `calibration.json`, et copiez le fichier aux trois endroits de la section 9.2 (les tests vérifient qu'ils sont égaux).
- [ ] `make check-svc S=review` et `pnpm check` dans `apps/desktop` passent.
- [ ] La pull request montre l'erreur hors échantillon avant et après, en moyenne et par tranche, ainsi que l'erreur du classement de partie.
- [ ] Ce document reçoit une nouvelle sous-section dans la section 8 (ce qui a été essayé, ce qui a été gardé, les chiffres), les nouvelles constantes en section 8.6 et dans tous les nombres qui en dépendent (sections 5.1, 5.2, 6 et 7, l'annexe). `docs/ENGINE.md` reçoit les nouvelles constantes. Reconstruisez les PDF (section 9.7).
- [ ] La version anglaise reçoit les mêmes modifications.

## 9.5 Ajouter des parties à l'étalonnage

Plus de joueurs dans les tranches minces (section 10.1) est le gain le plus sûr. Démarrez la pile (`make up`), puis, depuis la racine du dépôt :

```
docker run --rm -u $(id -u):$(id -g) -v $PWD/services/review:/src -w /src \
  -v $PWD/data/raw:/data -e HOME=/tmp -e UV_CACHE_DIR=/tmp/uv \
  -e UV_PROJECT_ENVIRONMENT=/tmp/venv --add-host host.docker.internal:host-gateway \
  rg-toolchain/review uv run python scripts/calibrate.py \
  --analysis http://host.docker.internal:8084 \
  --cache /data/review-calibration-cache.json --out /src/calibration.json \
  --per-user 30 <les noms de fit.accounts> nouveau-joueur-1 nouveau-joueur-2:100
```

`nom:nombre` prend ce nombre de parties d'un joueur. Seules les parties absentes du cache coûtent du temps de moteur. Choisissez des joueurs dont le classement tombe dans les tranches les plus minces ; le script ne garde que les parties qui portent une précision de référence pour les deux camps.

## 9.6 Juger un résultat

- L'**erreur hors échantillon moyenne** doit baisser. Une baisse de moins de 0,05 point environ reste dans le bruit de 828 parties.
- **Aucune tranche ne doit beaucoup se dégrader.** Les tranches pèsent autant dans l'ajustement, mais un gain à 2800 et plus payé par la tranche 800–1199 n'est pas un gain pour la plupart des joueurs.
- L'**erreur du classement de partie** ne doit pas monter de plus de quelques points.
- **Regardez aussi les classes.** L'ajustement ne mesure que la précision. Quand une modification touche aux classes, relisez quelques parties à la main et comptez chaque classe avant et après.

## 9.7 Produire les PDF

Les PDF sont produits à partir du Markdown avec pandoc et Typst, dans Docker, avec le gabarit `docs/review/pdf/template.typ`. Depuis la racine du dépôt :

```
docs/review/pdf/build.sh
```

Le script écrit `game-review-method.pdf` et `game-review-method.fr.pdf` à côté de leur Markdown. Validez-les avec le Markdown dont ils proviennent.

# 10. Limites connues et problèmes ouverts

## 10.1 Ce qui reste imprécis

| Limite | Ce qu'elle fait | Par où commencer |
|------|----------|----------|
| **Tranches de classement minces** | 1600–1999 compte 18 camps et 800–1199 en compte 97 ; 800–1199 est la tranche la moins précise (9,11 points). | Ajouter des joueurs (section 9.5) et réajuster. Le gain le plus sûr. |
| **Le classement de partie** | 157 points d'écart pour un joueur jamais vu, 202 en 1200–1599. Il exige le classement de l'adversaire et plafonne à 3200. | Essayer d'autres entrées dans la régression (le nombre de coups, la cadence), mesurées avec chaque joueur mis de côté. |
| **Une seule courbe de % de gain pour tous** | Une position à +2 se convertit bien plus facilement à 2400 qu'à 800 ; une pente qui suit les classements n'a pas aidé (section 8.5). | L'estimation gain/nulle/perte de Stockfish lui-même. Elle exige de rechercher à nouveau les parties : le cache ne la contient pas. |
| **Profondeur 18** | Les tactiques au-delà d'environ neuf coups de chaque côté échappent ; un sacrifice dont le sens est plus loin est jugé comme le moteur le voit à profondeur 18. | Mesurer l'erreur à profondeur 20–22 sur une partie des parties ; garder la profondeur la moins coûteuse qui aide. |
| **Deux lignes** | Great ne regarde que le deuxième meilleur coup ; une troisième ligne distinguerait plus sûrement un coup unique de l'un de deux bons coups. | Chercher trois lignes sur une partie des parties et comparer les Great trouvés. |
| **Le test de sacrifice est local** | « Laissé en prise » juge une pièce d'après ses attaquants et défenseurs, sans calcul complet des échanges ; il manque une rare offre et en compte une rare fausse. | Une évaluation statique des échanges sur chaque prise de la case. |
| **Les classes ne sont pas étalonnées** | L'ajustement ne vise que la précision. Les seuils des classes (2, 5, 10, 20 points ; les conditions de Great et Brilliant) sont fixés à la main. | Recueillir des classes de référence pour les parties d'étalonnage et mesurer l'accord classe par classe. |
| **Le serveur et l'application diffèrent un peu** | 0,1 à 1,3 point de précision sur deux parties mesurées ; environ un coup sur dix change de classe. | Une table de hachage neuve pour chaque partie sur le serveur, ou un processus du moteur par partie. |
| **Chess960** | Les parties Chess960 ne sont pas analysées. | Le moteur les cherche déjà ; l'analyse a besoin des règles de roque du Chess960 (chessops dans l'application, python-chess dans le service). |
| **Le temps de réflexion** | Non analysé : les commentaires de pendule des parties importées ne sont pas lus. | Lire `%clk` et montrer le temps par coup et le zeitnot à côté des classes. |
| **La cible** | La précision de référence est la méthode non publiée d'un tiers ; l'ajustement ne peut que s'en approcher, et hérite de ses choix. | Garder la cible, et mesurer aussi l'accord sur les classes (ci-dessus). |

## 10.2 Décisions prises

- **Un coup de pion peut être Brilliant** (2026-12-15). Les versions précédentes de ce document disaient qu'un coup de pion ne l'est jamais, alors que les deux copies du code permettent à un coup de pion d'être Brilliant quand il laisse une pièce en prise. La règle du code a été gardée, et la section 4.5 le dit désormais : un coup de pion n'est jamais un sacrifice accepté, mais il peut être l'offre d'une pièce laissée en prise.

# Références

[1] Les développeurs de Stockfish. *Stockfish 19*, moteur d'échecs UCI libre, GPL-3.0. <https://stockfishchess.org> ; source sur <https://github.com/official-stockfish/Stockfish>.

[2] S. Meyer-Kahlen et R. Huber. *The Universal Chess Interface (UCI) protocol*, 2000 et révisions suivantes. Le protocole par lequel l'application et le service `analysis` parlent à Stockfish.

[3] N. Fiekas. *python-chess: a chess library for Python*. <https://python-chess.readthedocs.io>.

[4] J. Hlywa. *chess.js: a TypeScript chess library*. <https://github.com/jhlywa/chess.js>.

[5] A. E. Elo. *The Rating of Chessplayers, Past and Present*. Arco, New York, 1978.

[6] FIDE. *Règles du jeu d'échecs* (*Laws of Chess*), FIDE Handbook E.01, articles 5 et 9 : la fin de la partie, les triple et quintuple répétitions, les règles des 50 et 75 coups. <https://handbook.fide.com>.

[7] La table des ouvertures utilisée pour les coups Book et le nom des ouvertures, CC0. Sa source et son commit figé : `contracts/fixtures/openings/README.md` et `SOURCE_COMMIT` dans ce dépôt.

[8] Royale Gambit Ultimate. `docs/ENGINE.md` (réglages du moteur, les formules en bref, analyses locale et serveur comparées) et `docs/DECISIONS.md` (ADR-08 : où l'analyse s'exécute et comment ses deux copies restent égales).

# Annexe : toutes les constantes et leur emplacement

| Constante | Valeur | Où |
|-------|-----------|-------|
| Profondeur, lignes | 18, 2 | `calibration.json` (`depth`, `multipv`) |
| Borne des notes, valeur du mat | ±1000 cp | `CEILING` dans `grading.py` ; `scoreCp` dans `grading.ts` |
| $k$ | 0,00368208 | `win_pct`, `winPct` |
| Tranches des classes | 2, 5, 10, 20 | `_band`, `band` |
| Seuils des mats | ±10,00 ; ±7,00 | `_mate_class`, `mateClass` |
| Book : perte maximale | 10 | `grade` |
| Miss : perte minimale | 10 | `grade` |
| Great | $w_{\text{avant}} - w_{\text{second}} \ge 10$, $w_{\text{second}} \le 50$, $w_{\text{après}} \ge 30$ | `grade` |
| Brilliant | $w_{\text{après}} \ge 50$, $w_{\text{second}} < 90$ ; laissé en prise : $w_{\text{avant}} < 80$, $w_{\text{après}} \ge 55$, au moins 2 en prise | `grade`, `_sacrifice`, `_left_to_take` |
| Valeur des pièces | 1, 3, 3, 5, 9 | `VALUES` |
| $a$, $b$, $c$, $w$, $s_b$, $s_c$ | 87,39 ; 0,1031 ; 19,33 ; 0,19 ; 0,179 ; 0,332 | `calibration.json` (`accuracy`) |
| Taille de fenêtre, bornes du poids | 2 à 8 positions ; 0,5 à 12 | `side_accuracies`, `sideAccuracies` |
| $r_0$, $r_1$, $r_2$ | 67,7 ; 0,961 ; 9,94 | `calibration.json` (`rating`) |
| Arrondi et bornes du classement de partie | à 50 près ; 100 à 3200 | `game_rating`, `gameRating` |
| Phases | 6 pièces ou moins ; les 10 premiers coups avec plus de 10 pièces | `phase` |
| Recherche de l'ouverture | les 40 premiers coups | `opening_of` |
