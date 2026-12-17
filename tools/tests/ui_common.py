"""Petits gestes partagés des tests d'interface (Playwright). Aucune donnée de patient : codes neutres seulement."""


def new_patient(pg, site='TST', timeout=15000):
    """« + Nouveau patient » comme un utilisateur : fenêtre des réglages de la bibliothèque à la première création
    (préfixe de site), puis nom demandé par prompt (le test répond par son gestionnaire de dialogues) ;
    attend que le dossier soit ouvert."""
    pg.click('#pNew')
    try:
        pg.wait_for_selector('.ls-site', timeout=3000)
        if not pg.evaluate("document.querySelector('.ls-site').disabled"):
            pg.fill('.ls-site', site)
        pg.click('.ls-ok')
    except Exception:
        pass
    pg.wait_for_function('() => !!(SV.app.dossier && SV.app.dossier.patient)', timeout=timeout)
    pg.wait_for_timeout(500)


def import_images(pg, paths):
    """Importer des NIfTI comme le menu « Importer des images › Fichiers NIfTI… » (imagePickMenu) : le champ #fileNifti
    n'a de gestionnaire qu'une fois le menu choisi ; on pose le même (importFiles) puis on choisit les fichiers."""
    pg.evaluate("""() => { const inp = document.getElementById('fileNifti'); inp.value = '';
      inp.onchange = e => { const F = [...e.target.files]; inp.value = ''; inp.onchange = null; if (F.length) SV.app.importFiles(F); }; }""")
    pg.set_input_files('#fileNifti', paths)
