# Mon assistant nutrition

Application web installable (PWA) pour suivre ses calories et sa prise de poids au quotidien.

- Objectif calorique calculé (formule Mifflin-St Jeor) ou fixé par le médecin
- Journal des repas : base d'aliments (dont plats tunisiens) ou photo analysée par l'IA Gemini (clé gratuite saisie dans l'app)
- « Dire » : dictée ou texte libre (« 10 cuillères de couscous et une demi pomme de terre… »), conversion des mesures, recherche web des calories des produits de marque
- Calories introuvables demandées à l'utilisateur puis retenues dans « Mes aliments »
- Recherche de produits emballés sur Open Food Facts
- Objectif de prise de poids réglable, dont un mode Maximum avec montée progressive sur 3 semaines
- Recommandations de collations selon les calories restantes
- Rappels de repas et d'eau, export vers Google Agenda
- Courbe de poids et ajustement de l'objectif
- Données enregistrées uniquement sur le téléphone, fonctionne hors ligne

## Installation sur Android

1. Ouvrir l'adresse de l'app dans Chrome.
2. Menu ⋮ › « Installer l'application » (ou « Ajouter à l'écran d'accueil »).

## Lancer en local

```
python -m http.server 8765
```

puis ouvrir http://localhost:8765.

Cette application aide au suivi ; elle ne remplace pas l'avis d'un médecin ou d'un·e diététicien·ne.
