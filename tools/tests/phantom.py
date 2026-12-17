"""T1 fantôme entièrement synthétique (aucune donnée de patient) pour les tests d'imagerie : tête ellipsoïde, scalp, crâne,
LCR, substance grise et blanche, scissure interhémisphérique. Utilisé par make_synth_ct.py --fantome et test_anat_ui.py."""
import numpy as np


def phantom(n=256, seed=11):
    """→ (t1 float32, étiquettes int16 : 1 = LCR, 2 = SG, 3 = SB, affine 4×4) ; grille n³ à 1 mm, RAS, centrée sur l'origine."""
    A = np.eye(4); A[:3, 3] = -n / 2
    g = np.indices((n, n, n), dtype=np.float32) - n / 2 + 0.5
    x, y, z = g[0], g[1] - 8, g[2] - 10
    r = np.sqrt((x / 68) ** 2 + (y / 86) ** 2 + (z / 62) ** 2)
    lab = np.zeros((n, n, n), np.int16); lab[r < 1.0] = 1; lab[r < 0.95] = 2; lab[r < 0.80] = 3
    lab[(np.abs(x) < 2) & (r < 0.95)] = 1
    t1 = np.zeros((n, n, n), np.float32); t1[r < 1.25] = 90; t1[r < 1.18] = 20; t1[r < 1.06] = 30
    t1[lab == 1] = 25; t1[lab == 2] = 80; t1[lab == 3] = 140
    t1 += np.random.default_rng(seed).normal(0, 3, t1.shape).astype(np.float32)
    return np.clip(t1, 0, None), lab, A


def save_t1(path, n=256):
    """écrit le T1 fantôme en NIfTI (nibabel) et rend son chemin"""
    import nibabel as nib
    t1, _, A = phantom(n)
    nib.save(nib.Nifti1Image(t1, A), path)
    return path
