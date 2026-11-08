import {expect,test} from '@playwright/test';

test('connexion puis parcours de planification jusqu’à publication',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Choisissez votre profil'})).toBeVisible();
 await page.getByRole('button',{name:/Administrateur organisation/}).click();
 await page.getByRole('button',{name:'Continuer'}).click();
 await page.getByRole('button',{name:'Entrer dans EduPlan'}).click();
 await expect(page.getByRole('heading',{name:'Bienvenue dans EduPlan'})).toBeVisible();
 await page.getByRole('button',{name:/Génération intelligente/}).click();
 await page.getByRole('button',{name:/Générer l’emploi du temps/}).click();
 await page.getByRole('button',{name:/Voir le calendrier/}).click();
 await expect(page.getByText('Calendrier hebdomadaire')).toBeVisible();
 if((page.viewportSize()?.width||1000)<900)await page.getByRole('button',{name:'Ouvrir la navigation'}).click();
 await page.getByRole('button',{name:/Conflits/}).click();
 await page.getByRole('button',{name:/Valider/}).click();
 await page.getByRole('button',{name:/Publier/}).click();
 await expect(page.getByText('Emploi du temps publié',{exact:true})).toBeVisible();
});

test('création de structure profonde via le parcours accessible',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:/Administrateur organisation/}).click();
 await page.getByRole('button',{name:'Continuer'}).click();
 await page.getByRole('button',{name:'Entrer dans EduPlan'}).click();
 await page.getByRole('button',{name:/Structure académique/}).click();
 await page.getByLabel('Nom de la nouvelle entité *').fill('Sous-groupe régional');
 await page.getByLabel('Code').first().fill('SGR');
 await page.getByRole('button',{name:/Créer et afficher/}).click();
 await expect(page.getByText('Sous-groupe régional').first()).toBeVisible();
});
