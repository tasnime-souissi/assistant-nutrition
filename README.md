# Mon assistant nutrition

Application web installable (PWA) pour suivre ses calories et sa prise de poids au quotidien.

- Objectif calorique calculé (formule Mifflin-St Jeor) ou fixé par le médecin
- Journal des repas : base d'aliments (dont plats tunisiens), photo ou description analysée par l'IA Gemini (clé gratuite saisie dans l'app)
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
