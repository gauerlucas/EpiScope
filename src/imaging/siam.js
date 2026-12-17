/* EpiScope — siam.js : import des segmentations SIAM (Segment It All Model ; Valabregue, Khemir, Bardinet, Rousseau,
 * Auzias & Dorent 2026, arXiv 2605.02737 ; github.com/romainVala/SIAM, licence Apache-2.0).
 *
 * SIAM est un réseau nnU-Net (PyTorch) entraîné sur des données synthétiques : robuste au contraste (T1, T2, FLAIR, CT),
 * à la résolution et aux lésions. Ses poids (~20 Go pour le modèle 4 complet) et son calcul (cascade 1 mm → 0,5 mm,
 * plusieurs plis) ne tiennent pas dans le fichier HTML hors ligne : SIAM tourne à côté (`siam-pred`, Docker) et EpiScope
 * importe son résultat, dans l'espace du T1 de référence :
 *   - carte regroupée du modèle 4 (`--regroup_regions`) : All_lab_AssN_* (cortex BrainCOLOR / Neuromorphometrics,
 *     50 régions par hémisphère) ou All_lab_Allen_* (cortex de l'atlas Allen, 53 régions par hémisphère) ;
 *   - carte des 8 tissus seule (`-r none`) : 1 SG, 2 thalamus, 3 noyaux, 4 SB, 5 cervelet, 6 LCR, 7 os, 8 tête.
 *
 * Passage vers le modèle aparc+aseg d'EpiScope (Desikan-Killiany + aseg, 104 classes) :
 *   - structures profondes, ventricules, tronc, cervelet, SB : code aseg correspondant, imposé (labelsIn) ;
 *   - cortex : SIAM donne le gyrus, pas la région de Desikan. Chaque région SIAM reçoit la liste des régions de Desikan
 *     qu'elle peut recouvrir (CAND ci-dessous) ; la méthode atlas propose une étiquette de Desikan d'après le gabarit,
 *     refine() la garde si elle est dans la liste, sinon prend la région de la liste la plus fréquente dans ce gyrus.
 *     Le côté est celui de SIAM (R_ / L_). Les frontières entre deux régions de Desikan d'un même gyrus SIAM restent
 *     donc celles du gabarit (approximatives) ; les frontières des gyrus sont celles de SIAM ;
 *   - étiquettes d'anomalie (Lesion, Tumor, edema) : laissées sans étiquette, comptées (cm³) ;
 *   - tête, os, dure-mère, vaisseaux hors cerveau : hors cerveau.
 * Tables d'étiquettes recopiées par tools/make_siam_labels.py (entre les marqueurs <siam-labels>).
 *
 * API (SV.Siam), sans DOM :
 *   table(variant) → Map(étiquette → { name, group }) ; variant 'assn' | 'allen'
 *   target(name, group) → { code, tissue, ctx, lesion } (code aseg sans côté ou par côté, régions de Desikan)
 *   isSiamName(fileName) ; variantOf(R, fileName) ; fromLabels(R, N3, meta, fileName) ; fromTissue(R, N3)
 *   refine(labels, cortex, cand) → { kept, moved, filled } (labels modifié en place) */
(function (factory) {
  const G = typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {});
  factory(G);
  (G._factories = G._factories || {}).siam = factory; // fabrique réutilisée dans les workers (voir work.js)
})(function (SV) {
  'use strict';
  // <siam-labels>
  const ASSN =
    '1:R_CSF:CSF,2:L_CSF:CSF,3:R_hypophysis:WM,4:L_hypophysis:WM,5:R_cerebellar_deep_nuclei:Cereb_nu,6:L_cerebellar_deep_nuclei:Cereb_nu,7:R_Dura:CSF,8:L_Dura:CSF,9:R_vascular_brain:CSF,10:L_vascular_brain:CSF,11:R_vascular_head:Head,12:L_vascular_head:Head,13:R_Muscles_Superior:Head,14:L_Muscles_Superior:Head,15:R_FAT_SKIN:Head,16:L_FAT_SKIN:Head,17:R_skin_epidermis:Head,18:L_skin_epidermis:Head,19:R_nerve_II_optic:Head,20:L_nerve_II_optic:Head,21:R_Eye_muscle:Head,22:L_Eye_muscle:Head,23:R_Eye_Fat:Head,24:L_Eye_Fat:Head,25:R_Eye_ball:Head,26:L_Eye_ball:Head,27:R_head_gland:Head,28:L_head_gland:Head,29:R_BodyOther:Head,30:L_BodyOther:Head,31:R_BodyFat:Head,32:L_BodyFat:Head,33:R_CSF_head:Head,34:L_CSF_head:Head,35:R_Dura_head:Head,36:L_Dura_head:Head,37:R_WM_head:Head,38:L_WM_head:Head,39:R_basal_Forebrain:GM,40:L_basal_Forebrain:GM,41:R_anterior_cingulate_gyrus:GM,42:L_anterior_cingulate_gyrus:GM,43:R_anterior_insula:GM,44:L_anterior_insula:GM,45:R_anterior_orbital_gyrus:GM,46:L_anterior_orbital_gyrus:GM,47:R_angular_gyrus:GM,48:L_angular_gyrus:GM,49:R_calcarine_cortex:GM,50:L_calcarine_cortex:GM,51:R_central_operculum:GM,52:L_central_operculum:GM,53:R_cuneus:GM,54:L_cuneus:GM,55:R_entorhinal_area:GM,56:L_entorhinal_area:GM,57:R_frontal_operculum:GM,58:L_frontal_operculum:GM,59:R_frontal_pole:GM,60:L_frontal_pole:GM,61:R_fusiform_gyrus:GM,62:L_fusiform_gyrus:GM,63:R_gyrus_rectus:GM,64:L_gyrus_rectus:GM,65:R_inf_occipital_gyrus:GM,66:L_inf_occipital_gyrus:GM,67:R_inf_temporal_gyrus:GM,68:L_inf_temporal_gyrus:GM,69:R_lingual_gyrus:GM,70:L_lingual_gyrus:GM,71:R_lateral_orbital_gyrus:GM,72:L_lateral_orbital_gyrus:GM,73:R_middle_cingulate_gyrus:GM,74:L_middle_cingulate_gyrus:GM,75:R_medial_frontal_cortex:GM,76:L_medial_frontal_cortex:GM,77:R_middle_frontal_gyrus:GM,78:L_middle_frontal_gyrus:GM,79:R_middle_occipital_gyrus:GM,80:L_middle_occipital_gyrus:GM,81:R_medial_orbital_gyrus:GM,82:L_medial_orbital_gyrus:GM,83:R_postcentral_gyrus_medial_segment:GM,84:L_postcentral_gyrus_medial_segment:GM,85:R_precentral_gyrus_medial_segment:GM,86:L_precentral_gyrus_medial_segment:GM,87:R_sup_frontal_gyrus_medial_segment:GM,88:L_sup_frontal_gyrus_medial_segment:GM,89:R_middle_temporal_gyrus:GM,90:L_middle_temporal_gyrus:GM,91:R_occipital_pole:GM,92:L_occipital_pole:GM,93:R_occipital_fusiform_gyrus:GM,94:L_occipital_fusiform_gyrus:GM,95:R_opercular_inf_frontal_gyrus:GM,96:L_opercular_inf_frontal_gyrus:GM,97:R_orbital_inf_frontal_gyrus:GM,98:L_orbital_inf_frontal_gyrus:GM,99:R_posterior_cingulate_gyrus:GM,100:L_posterior_cingulate_gyrus:GM,101:R_precuneus:GM,102:L_precuneus:GM,103:R_parahippocampal_gyrus:GM,104:L_parahippocampal_gyrus:GM,105:R_posterior_insula:GM,106:L_posterior_insula:GM,107:R_parietal_operculum:GM,108:L_parietal_operculum:GM,109:R_postcentral_gyrus:GM,110:L_postcentral_gyrus:GM,111:R_posterior_orbital_gyrus:GM,112:L_posterior_orbital_gyrus:GM,113:R_planum_polare:GM,114:L_planum_polare:GM,115:R_precentral_gyrus:GM,116:L_precentral_gyrus:GM,117:R_planum_temporale:GM,118:L_planum_temporale:GM,119:R_subcallosal_area:GM,120:L_subcallosal_area:GM,121:R_sup_frontal_gyrus:GM,122:L_sup_frontal_gyrus:GM,123:R_supplementary_motor_cortex:GM,124:L_supplementary_motor_cortex:GM,125:R_supramarginal_gyrus:GM,126:L_supramarginal_gyrus:GM,127:R_sup_occipital_gyrus:GM,128:L_sup_occipital_gyrus:GM,129:R_sup_parietal_lobule:GM,130:L_sup_parietal_lobule:GM,131:R_sup_temporal_gyrus:GM,132:L_sup_temporal_gyrus:GM,133:R_temporal_pole:GM,134:L_temporal_pole:GM,135:R_triangular_inf_frontal_gyrus:GM,136:L_triangular_inf_frontal_gyrus:GM,137:R_transverse_temporal_gyrus:GM,138:L_transverse_temporal_gyrus:GM,139:R_dorsal_lateral_geniculate_nucleus:WM,140:L_dorsal_lateral_geniculate_nucleus:WM,141:R_pineal_body:WM,142:L_pineal_body:WM,143:R_hypothalamus:WM,144:L_hypothalamus:WM,145:R_preoptic_region_of_HTH:WM,146:L_preoptic_region_of_HTH:WM,147:R_supraoptic_region_of_HTH:WM,148:L_supraoptic_region_of_HTH:WM,149:R_tuberal_region_of_HTH:WM,150:L_tuberal_region_of_HTH:WM,151:R_mammillary_region_of_HTH:WM,152:L_mammillary_region_of_HTH:WM,153:R_WM:WM,154:L_WM:WM,155:R_anterior_commissure:WM,156:L_anterior_commissure:WM,157:R_corpus_callosum:WM,158:L_corpus_callosum:WM,159:R_fornix:WM,160:L_fornix:WM,161:R_white_matter_of_hindbrain:WM,162:L_white_matter_of_hindbrain:WM,163:R_pretectal_region:WM,164:L_pretectal_region:WM,165:R_midbrain_tegmentum:WM,166:L_midbrain_tegmentum:WM,167:R_cerebral_peduncle_crus_cerebri:WM,168:L_cerebral_peduncle_crus_cerebri:WM,169:R_superior_cerebellar_peduncle_brachium_conjunctivum:WM,170:L_superior_cerebellar_peduncle_brachium_conjunctivum:WM,171:R_basilar_part_of_pons:WM,172:L_basilar_part_of_pons:WM,173:R_pontine_tegmentum:WM,174:L_pontine_tegmentum:WM,175:R_pyramidal_part_of_medulla_oblongata:WM,176:L_pyramidal_part_of_medulla_oblongata:WM,177:R_tegmentum_of_medulla_oblongata:WM,178:L_tegmentum_of_medulla_oblongata:WM,179:R_inferior_olive:WM,180:L_inferior_olive:WM,181:R_inferior_cerebellar_peduncle:WM,182:L_inferior_cerebellar_peduncle:WM,183:R_middle_cerebellar_peduncle:WM,184:L_middle_cerebellar_peduncle:WM,185:R_optic_radiation:WM,186:L_optic_radiation:WM,187:R_superior_colliculus:WM,188:L_superior_colliculus:WM,189:R_inferior_colliculus:WM,190:L_inferior_colliculus:WM,191:R_Brain_optical_track:WM,192:L_Brain_optical_track:WM,193:R_anterior_horn_of_lateral_ventricle:CSF,194:L_anterior_horn_of_lateral_ventricle:CSF,195:R_body_of_lateral_ventricle:CSF,196:L_body_of_lateral_ventricle:CSF,197:R_atrium_of_lateral_ventricle:CSF,198:L_atrium_of_lateral_ventricle:CSF,199:R_posterior_horn_of_lateral_ventricle:CSF,200:L_posterior_horn_of_lateral_ventricle:CSF,201:R_inferior_horn_of_lateral_ventricle:CSF,202:L_inferior_horn_of_lateral_ventricle:CSF,203:R_third_ventricle:CSF,204:L_third_ventricle:CSF,205:R_cerebral_aqueduct:CSF,206:L_cerebral_aqueduct:CSF,207:R_fourth_ventricle:CSF,208:L_fourth_ventricle:CSF,209:R_choroid_anterior_horn_of_lateral_ventricle:CSF,210:L_choroid_anterior_horn_of_lateral_ventricle:CSF,211:R_choroid_body_of_lateral_ventricle:CSF,212:L_choroid_body_of_lateral_ventricle:CSF,213:R_choroid_atrium_of_lateral_ventricle:CSF,214:L_choroid_atrium_of_lateral_ventricle:CSF,215:R_Lobules_I-II:Cereb,216:L_Lobules_I-II:Cereb,217:R_Lobule_III:Cereb,218:L_Lobule_III:Cereb,219:R_Lobule_IV:Cereb,220:L_Lobule_IV:Cereb,221:R_Lobule_V:Cereb,222:L_Lobule_V:Cereb,223:R_Lobule_VI:Cereb,224:L_Lobule_VI:Cereb,225:R_Crus_I:Cereb,226:L_Crus_I:Cereb,227:R_Crus_II:Cereb,228:L_Crus_II:Cereb,229:R_Lobule_VIIB:Cereb,230:L_Lobule_VIIB:Cereb,231:R_Lobule_VIIIA:Cereb,232:L_Lobule_VIIIA:Cereb,233:R_Lobule_VIIIB:Cereb,234:L_Lobule_VIIIB:Cereb,235:R_Lobule_IX:Cereb,236:L_Lobule_IX:Cereb,237:R_Lobule_X:Cereb,238:L_Lobule_X:Cereb,239:R_thalamus:Thal,240:L_thalamus:Thal,241:R_anterior_nuclear_complex_of_thalamus:Thal,242:L_anterior_nuclear_complex_of_thalamus:Thal,243:R_lateral_dorsal_nucleus_of_thalamus:Thal,244:L_lateral_dorsal_nucleus_of_thalamus:Thal,245:R_mediodorsal_nucleus_of_thalamus:Thal,246:L_mediodorsal_nucleus_of_thalamus:Thal,247:R_reuniens_nucleus_of_thalamus:Thal,248:L_reuniens_nucleus_of_thalamus:Thal,249:R_lateral_posterior_nucleus_of_thalamus:Thal,250:L_lateral_posterior_nucleus_of_thalamus:Thal,251:R_pulvinar_of_thalamus:Thal,252:L_pulvinar_of_thalamus:Thal,253:R_ventral_anterior_nucleus_of_thalamus:Thal,254:L_ventral_anterior_nucleus_of_thalamus:Thal,255:R_ventral_lateral_nucleus_of_thalamus:Thal,256:L_ventral_lateral_nucleus_of_thalamus:Thal,257:R_ventral_posterior_lateral_nucleus:Thal,258:L_ventral_posterior_lateral_nucleus:Thal,259:R_ventral_posterior_medial_nucleus:Thal,260:L_ventral_posterior_medial_nucleus:Thal,261:R_medial_geniculate_nuclei:Thal,262:L_medial_geniculate_nuclei:Thal,263:R_centromedian_nucleus_of_thalamus:Thal,264:L_centromedian_nucleus_of_thalamus:Thal,265:R_parafascicular_nucleus_of_the_thalamus:Thal,266:L_parafascicular_nucleus_of_the_thalamus:Thal,267:R_habenular_nuclei:Thal,268:L_habenular_nuclei:Thal,269:R_zona_incerta:Thal,270:L_zona_incerta:Thal,271:R_midline_nuclear_complex:Thal,272:L_midline_nuclear_complex:Thal,273:R_head_of_caudate:Caud,274:L_head_of_caudate:Caud,275:R_body_of_caudate:Caud,276:L_body_of_caudate:Caud,277:R_tail_of_caudate:Caud,278:L_tail_of_caudate:Caud,279:R_putamen:Put,280:L_putamen:Put,281:R_nucleus_accumbens:ACC,282:L_nucleus_accumbens:ACC,283:R_claustrum:Claus,284:L_claustrum:Claus,285:R_basal_forebrain:Stri,286:L_basal_forebrain:Stri,287:R_septal_nuclei:Stri,288:L_septal_nuclei:Stri,289:R_bed_nucleus_of_stria_terminalis:Stri,290:L_bed_nucleus_of_stria_terminalis:Stri,291:R_posteroventral_putamen:Put,292:L_posteroventral_putamen:Put,293:R_external_segment_of_globus_pallidus:Pal,294:L_external_segment_of_globus_pallidus:Pal,295:R_internal_segment_of_globus_pallidus:Pal,296:L_internal_segment_of_globus_pallidus:Pal,297:R_RU:RU,298:L_RU:RU,299:R_SN:SN,300:L_SN:SN,301:R_STN:STN,302:L_STN:STN,303:R_head_of_hippocampus:Hippo,304:L_head_of_hippocampus:Hippo,305:R_body_of_hippocampus:Hippo,306:L_body_of_hippocampus:Hippo,307:R_tail_of_hippocampus:Hippo,308:L_tail_of_hippocampus:Hippo,309:R_amygdaloid_complex:Amyg,310:L_amygdaloid_complex:Amyg,311:R_anterior_amygdaloid_area:Amyg,312:L_anterior_amygdaloid_area:Amyg,313:R_central_nuclear_group:Amyg,314:L_central_nuclear_group:Amyg,315:R_lateral_nucleus:Amyg,316:L_lateral_nucleus:Amyg,317:R_basolateral_nucleus_basal_nucleus:Amyg,318:L_basolateral_nucleus_basal_nucleus:Amyg,319:R_basomedial_nucleus_accessory_basal_nucleus:Amyg,320:L_basomedial_nucleus_accessory_basal_nucleus:Amyg,321:R_anterior_cortical_nucleus:Amyg,322:L_anterior_cortical_nucleus:Amyg,323:R_posterior_cortical_nucleus:Amyg,324:L_posterior_cortical_nucleus:Amyg,325:R_medial_nucleus:Amyg,326:L_medial_nucleus:Amyg,327:R_amygdalohippocampal_area:Amyg,328:L_amygdalohippocampal_area:Amyg,329:R_Skull:Skull,330:L_Skull:Skull,331:R_Skull_diploe:Skull,332:L_Skull_diploe:Skull,333:R_maxilar_inf:Skull,334:L_maxilar_inf:Skull,335:R_maxilar_inf_diploe:Skull,336:L_maxilar_inf_diploe:Skull,337:R_nose_Air:Skull,338:L_nose_Air:Skull,339:R_nose_Skull:Skull,340:L_nose_Skull:Skull,341:R_nose_Skull_diploe:Skull,342:L_nose_Skull_diploe:Skull,343:R_nose_mucose:Skull,344:L_nose_mucose:Skull,345:R_ears_air:Skull,346:L_ears_air:Skull,347:R_ears_skull:Skull,348:L_ears_skull:Skull,349:R_Vertebra:Skull,350:L_Vertebra:Skull,351:R_Vertebra_diploe:Skull,352:L_Vertebra_diploe:Skull,353:Lesion_MS_WM:Lesion,354:Lesion_MS_GM:Lesion,355:Lesion_MS_Striatum:Lesion,356:Lesion_MS_Thal:Lesion,357:Lesion_MS_MTL:Lesion,358:Tumor_core:Lesion,359:Tumor_necrosis:Lesion,360:Tumor_enhancing:Lesion,363:edema_WM:Lesion,364:edema_GM:Lesion,365:edema_Cereb:Lesion,366:edema_Thal:Lesion,367:edema_Stria:Lesion';
  const ALLEN =
    "1:R_CSF:CSF,2:L_CSF:CSF,3:R_hypophysis:WM,4:L_hypophysis:WM,5:R_cerebellar_deep_nuclei:Cereb_nu,6:L_cerebellar_deep_nuclei:Cereb_nu,7:R_Dura:CSF,8:L_Dura:CSF,9:R_vascular_brain:CSF,10:L_vascular_brain:CSF,11:R_vascular_head:Head,12:L_vascular_head:Head,13:R_Muscles_Superior:Head,14:L_Muscles_Superior:Head,15:R_FAT_SKIN:Head,16:L_FAT_SKIN:Head,17:R_skin_epidermis:Head,18:L_skin_epidermis:Head,19:R_nerve_II_optic:Head,20:L_nerve_II_optic:Head,21:R_Eye_muscle:Head,22:L_Eye_muscle:Head,23:R_Eye_Fat:Head,24:L_Eye_Fat:Head,25:R_Eye_ball:Head,26:L_Eye_ball:Head,27:R_head_gland:Head,28:L_head_gland:Head,29:R_BodyOther:Head,30:L_BodyOther:Head,31:R_BodyFat:Head,32:L_BodyFat:Head,33:R_CSF_head:Head,34:L_CSF_head:Head,35:R_Dura_head:Head,36:L_Dura_head:Head,37:R_WM_head:Head,38:L_WM_head:Head,39:R_anterior_olfactory_nucleus:GM,40:L_anterior_olfactory_nucleus:GM,41:R_piriform_cortex:GM,42:L_piriform_cortex:GM,43:R_frontal_agranular_insular_cortex_area_FI:GM,44:L_frontal_agranular_insular_cortex_area_FI:GM,45:R_temporal_agranular_insular_cortex_area_TI:GM,46:L_temporal_agranular_insular_cortex_area_TI:GM,47:R_precentral_gyrus:GM,48:L_precentral_gyrus:GM,49:R_superior_frontal_gyrus:GM,50:L_superior_frontal_gyrus:GM,51:R_middle_frontal_gyrus:GM,52:L_middle_frontal_gyrus:GM,53:R_inferior_frontal_gyrus_triangular_part:GM,54:L_inferior_frontal_gyrus_triangular_part:GM,55:R_inferior_frontal_gyrus_opercular_part:GM,56:L_inferior_frontal_gyrus_opercular_part:GM,57:R_gyrus_rectus_straight_gyrus:GM,58:L_gyrus_rectus_straight_gyrus:GM,59:R_medial_orbital_gyrus:GM,60:L_medial_orbital_gyrus:GM,61:R_anterior_intermediate_orbital_gyrus:GM,62:L_anterior_intermediate_orbital_gyrus:GM,63:R_posterior_intermediate_orbital_gyrus:GM,64:L_posterior_intermediate_orbital_gyrus:GM,65:R_lateral_orbital_gyrus:GM,66:L_lateral_orbital_gyrus:GM,67:R_paracentral_lobule_rostral_part:GM,68:L_paracentral_lobule_rostral_part:GM,69:R_frontal_operculum:GM,70:L_frontal_operculum:GM,71:R_postcentral_gyrus:GM,72:L_postcentral_gyrus:GM,73:R_supraparietal_lobule:GM,74:L_supraparietal_lobule:GM,75:R_supramarginal_gyrus:GM,76:L_supramarginal_gyrus:GM,77:R_angular_gyrus:GM,78:L_angular_gyrus:GM,79:R_precuneus:GM,80:L_precuneus:GM,81:R_paracentral_lobule_caudal_part:GM,82:L_paracentral_lobule_caudal_part:GM,83:R_superior_temporal_gyrus:GM,84:L_superior_temporal_gyrus:GM,85:R_middle_temporal_gyrus:GM,86:L_middle_temporal_gyrus:GM,87:R_inferior_temporal_gyrus:GM,88:L_inferior_temporal_gyrus:GM,89:R_occipitotemporal_fusiform_gyrus_temporal:GM,90:L_occipitotemporal_fusiform_gyrus_temporal:GM,91:R_transverse_temporal_gyrus_Heschl's_gyrus:GM,92:L_transverse_temporal_gyrus_Heschl's_gyrus:GM,93:R_planum_temporale:GM,94:L_planum_temporale:GM,95:R_temporal_pole:GM,96:L_temporal_pole:GM,97:R_planum_polare:GM,98:L_planum_polare:GM,99:R_occipital_pole:GM,100:L_occipital_pole:GM,101:R_cuneus:GM,102:L_cuneus:GM,103:R_lingual_gyrus:GM,104:L_lingual_gyrus:GM,105:R_occipitotemporal_fusiform_gyrus_occipital:GM,106:L_occipitotemporal_fusiform_gyrus_occipital:GM,107:R_inferior_occipital_gyrus:GM,108:L_inferior_occipital_gyrus:GM,109:R_superior_occipital_gyrus:GM,110:L_superior_occipital_gyrus:GM,111:R_cingulate_gyrus_rostral_anterior_part:GM,112:L_cingulate_gyrus_rostral_anterior_part:GM,113:R_cingulate_gyrus_caudal_posterior_part:GM,114:L_cingulate_gyrus_caudal_posterior_part:GM,115:R_cingulo-parahippocampal_isthmus:GM,116:L_cingulo-parahippocampal_isthmus:GM,117:R_subcallosal_gyrus_parolfactory_gyrus:GM,118:L_subcallosal_gyrus_parolfactory_gyrus:GM,119:R_anterior_parahippocampal_gyrus:GM,120:L_anterior_parahippocampal_gyrus:GM,121:R_posterior_parahippocampal_gyrus:GM,122:L_posterior_parahippocampal_gyrus:GM,123:R_ambiens_gyrus:GM,124:L_ambiens_gyrus:GM,125:R_long_insular_gyri:GM,126:L_long_insular_gyri:GM,127:R_short_insular_gyri:GM,128:L_short_insular_gyri:GM,129:R_limen_insula:GM,130:L_limen_insula:GM,131:R_lateral_olfactory_gyrus:GM,132:L_lateral_olfactory_gyrus:GM,133:R_parietal_operculum:GM,134:L_parietal_operculum:GM,135:R_paracingulate_gyrus:GM,136:L_paracingulate_gyrus:GM,137:R_rostral_gyrus:GM,138:L_rostral_gyrus:GM,139:R_frontomarginal_gyrus:GM,140:L_frontomarginal_gyrus:GM,141:R_frontal_pole:GM,142:L_frontal_pole:GM,143:R_perirhinal_gyrus_rostral_part_of_FuGt:GM,144:L_perirhinal_gyrus_rostral_part_of_FuGt:GM,145:R_dorsal_lateral_geniculate_nucleus:WM,146:L_dorsal_lateral_geniculate_nucleus:WM,147:R_pineal_body:WM,148:L_pineal_body:WM,149:R_hypothalamus:WM,150:L_hypothalamus:WM,151:R_preoptic_region_of_HTH:WM,152:L_preoptic_region_of_HTH:WM,153:R_supraoptic_region_of_HTH:WM,154:L_supraoptic_region_of_HTH:WM,155:R_tuberal_region_of_HTH:WM,156:L_tuberal_region_of_HTH:WM,157:R_mammillary_region_of_HTH:WM,158:L_mammillary_region_of_HTH:WM,159:R_WM:WM,160:L_WM:WM,161:R_anterior_commissure:WM,162:L_anterior_commissure:WM,163:R_corpus_callosum:WM,164:L_corpus_callosum:WM,165:R_fornix:WM,166:L_fornix:WM,167:R_white_matter_of_hindbrain:WM,168:L_white_matter_of_hindbrain:WM,169:R_pretectal_region:WM,170:L_pretectal_region:WM,171:R_midbrain_tegmentum:WM,172:L_midbrain_tegmentum:WM,173:R_cerebral_peduncle_crus_cerebri:WM,174:L_cerebral_peduncle_crus_cerebri:WM,175:R_superior_cerebellar_peduncle_brachium_conjunctivum:WM,176:L_superior_cerebellar_peduncle_brachium_conjunctivum:WM,177:R_basilar_part_of_pons:WM,178:L_basilar_part_of_pons:WM,179:R_pontine_tegmentum:WM,180:L_pontine_tegmentum:WM,181:R_pyramidal_part_of_medulla_oblongata:WM,182:L_pyramidal_part_of_medulla_oblongata:WM,183:R_tegmentum_of_medulla_oblongata:WM,184:L_tegmentum_of_medulla_oblongata:WM,185:R_inferior_olive:WM,186:L_inferior_olive:WM,187:R_inferior_cerebellar_peduncle:WM,188:L_inferior_cerebellar_peduncle:WM,189:R_middle_cerebellar_peduncle:WM,190:L_middle_cerebellar_peduncle:WM,191:R_optic_radiation:WM,192:L_optic_radiation:WM,193:R_superior_colliculus:WM,194:L_superior_colliculus:WM,195:R_inferior_colliculus:WM,196:L_inferior_colliculus:WM,197:R_Brain_optical_track:WM,198:L_Brain_optical_track:WM,199:R_anterior_horn_of_lateral_ventricle:CSF,200:L_anterior_horn_of_lateral_ventricle:CSF,201:R_body_of_lateral_ventricle:CSF,202:L_body_of_lateral_ventricle:CSF,203:R_atrium_of_lateral_ventricle:CSF,204:L_atrium_of_lateral_ventricle:CSF,205:R_posterior_horn_of_lateral_ventricle:CSF,206:L_posterior_horn_of_lateral_ventricle:CSF,207:R_inferior_horn_of_lateral_ventricle:CSF,208:L_inferior_horn_of_lateral_ventricle:CSF,209:R_third_ventricle:CSF,210:L_third_ventricle:CSF,211:R_cerebral_aqueduct:CSF,212:L_cerebral_aqueduct:CSF,213:R_fourth_ventricle:CSF,214:L_fourth_ventricle:CSF,215:R_choroid_anterior_horn_of_lateral_ventricle:CSF,216:L_choroid_anterior_horn_of_lateral_ventricle:CSF,217:R_choroid_body_of_lateral_ventricle:CSF,218:L_choroid_body_of_lateral_ventricle:CSF,219:R_choroid_atrium_of_lateral_ventricle:CSF,220:L_choroid_atrium_of_lateral_ventricle:CSF,221:R_Lobules_I-II:Cereb,222:L_Lobules_I-II:Cereb,223:R_Lobule_III:Cereb,224:L_Lobule_III:Cereb,225:R_Lobule_IV:Cereb,226:L_Lobule_IV:Cereb,227:R_Lobule_V:Cereb,228:L_Lobule_V:Cereb,229:R_Lobule_VI:Cereb,230:L_Lobule_VI:Cereb,231:R_Crus_I:Cereb,232:L_Crus_I:Cereb,233:R_Crus_II:Cereb,234:L_Crus_II:Cereb,235:R_Lobule_VIIB:Cereb,236:L_Lobule_VIIB:Cereb,237:R_Lobule_VIIIA:Cereb,238:L_Lobule_VIIIA:Cereb,239:R_Lobule_VIIIB:Cereb,240:L_Lobule_VIIIB:Cereb,241:R_Lobule_IX:Cereb,242:L_Lobule_IX:Cereb,243:R_Lobule_X:Cereb,244:L_Lobule_X:Cereb,245:R_thalamus:Thal,246:L_thalamus:Thal,247:R_anterior_nuclear_complex_of_thalamus:Thal,248:L_anterior_nuclear_complex_of_thalamus:Thal,249:R_lateral_dorsal_nucleus_of_thalamus:Thal,250:L_lateral_dorsal_nucleus_of_thalamus:Thal,251:R_mediodorsal_nucleus_of_thalamus:Thal,252:L_mediodorsal_nucleus_of_thalamus:Thal,253:R_reuniens_nucleus_of_thalamus:Thal,254:L_reuniens_nucleus_of_thalamus:Thal,255:R_lateral_posterior_nucleus_of_thalamus:Thal,256:L_lateral_posterior_nucleus_of_thalamus:Thal,257:R_pulvinar_of_thalamus:Thal,258:L_pulvinar_of_thalamus:Thal,259:R_ventral_anterior_nucleus_of_thalamus:Thal,260:L_ventral_anterior_nucleus_of_thalamus:Thal,261:R_ventral_lateral_nucleus_of_thalamus:Thal,262:L_ventral_lateral_nucleus_of_thalamus:Thal,263:R_ventral_posterior_lateral_nucleus:Thal,264:L_ventral_posterior_lateral_nucleus:Thal,265:R_ventral_posterior_medial_nucleus:Thal,266:L_ventral_posterior_medial_nucleus:Thal,267:R_medial_geniculate_nuclei:Thal,268:L_medial_geniculate_nuclei:Thal,269:R_centromedian_nucleus_of_thalamus:Thal,270:L_centromedian_nucleus_of_thalamus:Thal,271:R_parafascicular_nucleus_of_the_thalamus:Thal,272:L_parafascicular_nucleus_of_the_thalamus:Thal,273:R_habenular_nuclei:Thal,274:L_habenular_nuclei:Thal,275:R_zona_incerta:Thal,276:L_zona_incerta:Thal,277:R_midline_nuclear_complex:Thal,278:L_midline_nuclear_complex:Thal,279:R_head_of_caudate:Caud,280:L_head_of_caudate:Caud,281:R_body_of_caudate:Caud,282:L_body_of_caudate:Caud,283:R_tail_of_caudate:Caud,284:L_tail_of_caudate:Caud,285:R_putamen:Put,286:L_putamen:Put,287:R_nucleus_accumbens:ACC,288:L_nucleus_accumbens:ACC,289:R_claustrum:Claus,290:L_claustrum:Claus,291:R_basal_forebrain:Stri,292:L_basal_forebrain:Stri,293:R_septal_nuclei:Stri,294:L_septal_nuclei:Stri,295:R_bed_nucleus_of_stria_terminalis:Stri,296:L_bed_nucleus_of_stria_terminalis:Stri,297:R_posteroventral_putamen:Put,298:L_posteroventral_putamen:Put,299:R_external_segment_of_globus_pallidus:Pal,300:L_external_segment_of_globus_pallidus:Pal,301:R_internal_segment_of_globus_pallidus:Pal,302:L_internal_segment_of_globus_pallidus:Pal,303:R_RU:RU,304:L_RU:RU,305:R_SN:SN,306:L_SN:SN,307:R_STN:STN,308:L_STN:STN,309:R_head_of_hippocampus:Hippo,310:L_head_of_hippocampus:Hippo,311:R_body_of_hippocampus:Hippo,312:L_body_of_hippocampus:Hippo,313:R_tail_of_hippocampus:Hippo,314:L_tail_of_hippocampus:Hippo,315:R_amygdaloid_complex:Amyg,316:L_amygdaloid_complex:Amyg,317:R_anterior_amygdaloid_area:Amyg,318:L_anterior_amygdaloid_area:Amyg,319:R_central_nuclear_group:Amyg,320:L_central_nuclear_group:Amyg,321:R_lateral_nucleus:Amyg,322:L_lateral_nucleus:Amyg,323:R_basolateral_nucleus_basal_nucleus:Amyg,324:L_basolateral_nucleus_basal_nucleus:Amyg,325:R_basomedial_nucleus_accessory_basal_nucleus:Amyg,326:L_basomedial_nucleus_accessory_basal_nucleus:Amyg,327:R_anterior_cortical_nucleus:Amyg,328:L_anterior_cortical_nucleus:Amyg,329:R_posterior_cortical_nucleus:Amyg,330:L_posterior_cortical_nucleus:Amyg,331:R_medial_nucleus:Amyg,332:L_medial_nucleus:Amyg,333:R_amygdalohippocampal_area:Amyg,334:L_amygdalohippocampal_area:Amyg,335:R_Skull:Skull,336:L_Skull:Skull,337:R_Skull_diploe:Skull,338:L_Skull_diploe:Skull,339:R_maxilar_inf:Skull,340:L_maxilar_inf:Skull,341:R_maxilar_inf_diploe:Skull,342:L_maxilar_inf_diploe:Skull,343:R_nose_Air:Skull,344:L_nose_Air:Skull,345:R_nose_Skull:Skull,346:L_nose_Skull:Skull,347:R_nose_Skull_diploe:Skull,348:L_nose_Skull_diploe:Skull,349:R_nose_mucose:Skull,350:L_nose_mucose:Skull,351:R_ears_air:Skull,352:L_ears_air:Skull,353:R_ears_skull:Skull,354:L_ears_skull:Skull,355:R_Vertebra:Skull,356:L_Vertebra:Skull,357:R_Vertebra_diploe:Skull,358:L_Vertebra_diploe:Skull,359:Lesion_MS_WM:Lesion,360:Lesion_MS_GM:Lesion,361:Lesion_MS_Striatum:Lesion,362:Lesion_MS_Thal:Lesion,363:Lesion_MS_MTL:Lesion,364:Tumor_core:Lesion,365:Tumor_necrosis:Lesion,366:Tumor_enhancing:Lesion,367:edema_WM:Lesion,368:edema_GM:Lesion,369:edema_Cereb:Lesion,370:edema_Thal:Lesion,371:edema_Stria:Lesion";
  // </siam-labels>

  const cache = {};
  /** étiquette → { name, group } de la carte regroupée */
  function table(variant) {
    const key = variant === 'allen' ? 'allen' : 'assn';
    if (cache[key]) return cache[key];
    const m = new Map();
    for (const it of (key === 'allen' ? ALLEN : ASSN).split(',')) {
      const a = it.split(':');
      m.set(+a[0], { name: a[1], group: a[2] || '' });
    }
    return (cache[key] = m);
  }

  // codes aseg par côté [gauche, droit] ; nombre seul = sans côté
  const A = {
    WM: [2, 41],
    LV: [4, 43],
    ILV: [5, 44],
    CBWM: [7, 46],
    CBC: [8, 47],
    TH: [10, 49],
    CA: [11, 50],
    PU: [12, 51],
    PA: [13, 52],
    HI: [17, 53],
    AM: [18, 54],
    AC: [26, 58],
    VDC: [28, 60],
    V3: 14,
    V4: 15,
    BS: 16,
  };
  const TISSUE = {
    WM: 3,
    LV: 1,
    ILV: 1,
    CBWM: 3,
    CBC: 2,
    TH: 2,
    CA: 2,
    PU: 2,
    PA: 2,
    HI: 2,
    AM: 2,
    AC: 2,
    VDC: 3,
    V3: 1,
    V4: 1,
    BS: 3,
  };

  // gyrus SIAM → régions de Desikan possibles (la première est la plus probable)
  const CAND = {
    // BrainCOLOR / Neuromorphometrics (All_lab_AssN)
    anterior_cingulate_gyrus: ['rostralanteriorcingulate', 'caudalanteriorcingulate'],
    anterior_insula: ['insula'],
    posterior_insula: ['insula'],
    anterior_orbital_gyrus: ['lateralorbitofrontal', 'medialorbitofrontal'],
    angular_gyrus: ['inferiorparietal'],
    calcarine_cortex: ['pericalcarine', 'lingual', 'cuneus'],
    central_operculum: ['precentral', 'postcentral'],
    cuneus: ['cuneus', 'pericalcarine'],
    entorhinal_area: ['entorhinal'],
    frontal_operculum: ['parsopercularis', 'parstriangularis', 'insula'],
    frontal_pole: ['frontalpole', 'superiorfrontal', 'rostralmiddlefrontal'],
    fusiform_gyrus: ['fusiform'],
    gyrus_rectus: ['medialorbitofrontal'],
    inf_occipital_gyrus: ['lateraloccipital'],
    inf_temporal_gyrus: ['inferiortemporal'],
    lingual_gyrus: ['lingual', 'pericalcarine'],
    lateral_orbital_gyrus: ['lateralorbitofrontal', 'parsorbitalis'],
    middle_cingulate_gyrus: ['caudalanteriorcingulate', 'posteriorcingulate'],
    medial_frontal_cortex: ['medialorbitofrontal'],
    middle_frontal_gyrus: ['rostralmiddlefrontal', 'caudalmiddlefrontal'],
    middle_occipital_gyrus: ['lateraloccipital', 'inferiorparietal'],
    medial_orbital_gyrus: ['medialorbitofrontal', 'lateralorbitofrontal'],
    postcentral_gyrus_medial_segment: ['paracentral'],
    precentral_gyrus_medial_segment: ['paracentral'],
    sup_frontal_gyrus_medial_segment: ['superiorfrontal'],
    middle_temporal_gyrus: ['middletemporal', 'bankssts'],
    occipital_pole: ['lateraloccipital', 'pericalcarine', 'cuneus', 'lingual'],
    occipital_fusiform_gyrus: ['fusiform', 'lingual', 'lateraloccipital'],
    opercular_inf_frontal_gyrus: ['parsopercularis'],
    orbital_inf_frontal_gyrus: ['parsorbitalis', 'lateralorbitofrontal'],
    posterior_cingulate_gyrus: ['posteriorcingulate', 'isthmuscingulate'],
    precuneus: ['precuneus'],
    parahippocampal_gyrus: ['parahippocampal', 'entorhinal'],
    parietal_operculum: ['supramarginal', 'postcentral'],
    postcentral_gyrus: ['postcentral'],
    posterior_orbital_gyrus: ['lateralorbitofrontal', 'medialorbitofrontal'],
    planum_polare: ['superiortemporal'],
    precentral_gyrus: ['precentral'],
    planum_temporale: ['superiortemporal', 'transversetemporal', 'supramarginal'],
    subcallosal_area: ['medialorbitofrontal', 'rostralanteriorcingulate'],
    sup_frontal_gyrus: ['superiorfrontal'],
    supplementary_motor_cortex: ['superiorfrontal', 'paracentral'],
    supramarginal_gyrus: ['supramarginal'],
    sup_occipital_gyrus: ['superiorparietal', 'lateraloccipital'],
    sup_parietal_lobule: ['superiorparietal'],
    sup_temporal_gyrus: ['superiortemporal', 'bankssts'],
    temporal_pole: ['temporalpole', 'superiortemporal', 'middletemporal', 'inferiortemporal'],
    triangular_inf_frontal_gyrus: ['parstriangularis'],
    transverse_temporal_gyrus: ['transversetemporal'],
    // atlas Allen (All_lab_Allen)
    anterior_olfactory_nucleus: ['medialorbitofrontal'],
    piriform_cortex: ['lateralorbitofrontal', 'entorhinal', 'insula'],
    frontal_agranular_insular_cortex_area_FI: ['insula', 'lateralorbitofrontal'],
    temporal_agranular_insular_cortex_area_TI: ['insula', 'superiortemporal', 'temporalpole'],
    superior_frontal_gyrus: ['superiorfrontal'],
    inferior_frontal_gyrus_triangular_part: ['parstriangularis'],
    inferior_frontal_gyrus_opercular_part: ['parsopercularis'],
    gyrus_rectus_straight_gyrus: ['medialorbitofrontal'],
    anterior_intermediate_orbital_gyrus: ['lateralorbitofrontal', 'medialorbitofrontal'],
    posterior_intermediate_orbital_gyrus: ['lateralorbitofrontal'],
    paracentral_lobule_rostral_part: ['paracentral', 'superiorfrontal'],
    supraparietal_lobule: ['superiorparietal'],
    paracentral_lobule_caudal_part: ['paracentral'],
    superior_temporal_gyrus: ['superiortemporal', 'bankssts'],
    inferior_temporal_gyrus: ['inferiortemporal'],
    occipitotemporal_fusiform_gyrus_temporal: ['fusiform'],
    "transverse_temporal_gyrus_Heschl's_gyrus": ['transversetemporal'],
    occipitotemporal_fusiform_gyrus_occipital: ['fusiform', 'lingual', 'lateraloccipital'],
    inferior_occipital_gyrus: ['lateraloccipital'],
    superior_occipital_gyrus: ['lateraloccipital', 'superiorparietal'],
    cingulate_gyrus_rostral_anterior_part: ['rostralanteriorcingulate', 'caudalanteriorcingulate'],
    cingulate_gyrus_caudal_posterior_part: ['posteriorcingulate', 'caudalanteriorcingulate'],
    'cingulo-parahippocampal_isthmus': ['isthmuscingulate'],
    subcallosal_gyrus_parolfactory_gyrus: ['medialorbitofrontal', 'rostralanteriorcingulate'],
    anterior_parahippocampal_gyrus: ['entorhinal', 'parahippocampal'],
    posterior_parahippocampal_gyrus: ['parahippocampal'],
    ambiens_gyrus: ['entorhinal'],
    long_insular_gyri: ['insula'],
    short_insular_gyri: ['insula'],
    limen_insula: ['insula'],
    lateral_olfactory_gyrus: ['lateralorbitofrontal', 'medialorbitofrontal'],
    paracingulate_gyrus: ['superiorfrontal', 'caudalanteriorcingulate', 'rostralanteriorcingulate'],
    rostral_gyrus: ['medialorbitofrontal', 'rostralanteriorcingulate', 'superiorfrontal'],
    frontomarginal_gyrus: ['frontalpole', 'rostralmiddlefrontal', 'lateralorbitofrontal'],
    perirhinal_gyrus_rostral_part_of_FuGt: ['entorhinal', 'parahippocampal', 'fusiform'],
  };

  const NONE = { code: null, tissue: 0, ctx: null, lesion: false };
  const T = (k, tissue) => ({ code: k, tissue: tissue != null ? tissue : k ? TISSUE[k] : 0, ctx: null, lesion: false });
  /** destination d'une étiquette SIAM (nom sans côté) : code aseg symbolique (clé de A), tissu (1 LCR, 2 SG, 3 SB),
   *  régions de Desikan possibles, anomalie */
  function target(name, group) {
    const n = String(name || '').replace(/^[RL]_/, '');
    switch (group) {
      case 'GM':
        if (/^basal_forebrain$/i.test(n)) return T('VDC');
        return CAND[n]
          ? { code: null, tissue: 2, ctx: CAND[n], lesion: false }
          : { code: null, tissue: 2, ctx: [], lesion: false };
      case 'Thal':
        return T(/zona_incerta/.test(n) ? 'VDC' : 'TH');
      case 'Caud':
        return T('CA');
      case 'Put':
        return T('PU');
      case 'Pal':
        return T('PA');
      case 'ACC':
        return T('AC');
      case 'Hippo':
        return T('HI');
      case 'Amyg':
        return T('AM');
      case 'Claus':
        return T('WM');
      case 'Stri':
      case 'RU':
      case 'SN':
      case 'STN':
        return T('VDC');
      case 'Cereb':
        return T('CBC');
      case 'Cereb_nu':
        return T('CBWM');
      case 'Lesion':
        return { code: null, tissue: 0, ctx: null, lesion: true };
      case 'Head':
      case 'Skull':
        return NONE;
      case 'CSF':
        if (/^(Dura|pineal)/i.test(n)) return NONE;
        if (/vascular|^CSF$/.test(n)) return T(null, 1);
        if (/inferior_horn/.test(n)) return T('ILV');
        if (/third_ventricle/.test(n)) return T('V3');
        if (/fourth_ventricle|aqueduct/.test(n)) return T('V4');
        if (/lateral_ventricle/.test(n)) return T('LV');
        return T(null, 1);
      case 'WM':
        if (/hypophysis|pineal/.test(n)) return NONE;
        if (/corpus_callosum/.test(n)) return T(null, 3); // segments du corps calleux : ceux du gabarit
        if (/hypothalamus|_of_HTH|geniculate|optical_track/.test(n)) return T('VDC');
        if (/hindbrain|inferior_cerebellar|middle_cerebellar/.test(n)) return T('CBWM');
        if (/pretectal|colliculus|midbrain|peduncle|pons|pontine|medulla|olive/.test(n)) return T('BS');
        return T('WM');
      default:
        return NONE;
    }
  }

  /** le nom du fichier dit-il SIAM ? (sortie de siam-pred : préfixe siamV0x, carte regroupée All_lab_*) */
  const isSiamName = f => /siam|All_lab_(AssN|Allen)/i.test(String(f || '').replace(/^.*[\\/]/, ''));

  /** variante de la carte regroupée : d'après le nom, sinon d'après les volumes (AssN : hippocampe 303–308 plus gros
   *  que l'amygdale 309–314 ; Allen : noyau rouge / substance noire / NST 303–308, plus petits que l'hippocampe 309–314) */
  function variantOf(R, fileName) {
    const f = String(fileName || '');
    if (/All_lab_Allen|GM_?allen/i.test(f)) return { variant: 'allen', by: 'nom' };
    if (/All_lab_AssN|GM_?AssN/i.test(f)) return { variant: 'assn', by: 'nom' };
    let a = 0,
      b = 0,
      hi = 0;
    for (let o = 0; o < R.length; o++) {
      const v = R[o];
      if (v >= 303 && v <= 308) a++;
      else if (v >= 309 && v <= 314) b++;
      else if (v > 367) hi++;
    }
    return { variant: hi || b > a ? 'allen' : 'assn', by: 'volumes' };
  }

  /** carte regroupée SIAM (rééchantillonnée sur la grille conformée, valeurs entières) → tissus, structures imposées,
   *  gyrus du cortex. meta : { names, fsCodes } du modèle aparc+aseg ; vox : volume d'un voxel (mm³). */
  function fromLabels(R, N3, meta, fileName, vox) {
    const { variant, by } = variantOf(R, fileName),
      tab = table(variant),
      code2idx = new Map();
    (meta.fsCodes || []).forEach((c, i) => {
      if (i) code2idx.set(c, i);
    });
    const ctxIdx = (side, n) => meta.names.indexOf('ctx-' + (side === 'R' ? 'rh' : 'lh') + '-' + n);
    // étiquette SIAM → [tissu, étiquette imposée, cortex ?]
    const lut = new Map(),
      cand = {};
    for (const [lab, e] of tab) {
      const t = target(e.name, e.group),
        side = /^R_/.test(e.name) ? 'R' : /^L_/.test(e.name) ? 'L' : '';
      let idx = 0;
      if (t.code) {
        const c = A[t.code];
        idx = code2idx.get(Array.isArray(c) ? c[side === 'R' ? 1 : 0] : c) || 0;
      }
      if (t.ctx && t.ctx.length) cand[lab] = t.ctx.map(n => ctxIdx(side, n)).filter(i => i > 0);
      lut.set(lab, { tissue: t.tissue, idx, ctx: !!(t.ctx && t.ctx.length), lesion: t.lesion });
    }
    const tissue = new Uint8Array(N3),
      labelsIn = new Uint8Array(N3),
      cortex = new Uint16Array(N3),
      unknown = new Map();
    let lesion = 0,
      nCtx = 0;
    for (let o = 0; o < N3; o++) {
      const v = Math.round(R[o]);
      if (!v) continue;
      const e = lut.get(v);
      if (!e) {
        unknown.set(v, (unknown.get(v) || 0) + 1);
        continue;
      }
      if (e.lesion) {
        lesion++;
        continue;
      }
      tissue[o] = e.tissue;
      if (e.idx) labelsIn[o] = e.idx;
      if (e.ctx) {
        cortex[o] = v;
        nCtx++;
      }
    }
    const info = {
      kind: 'siam',
      variant,
      variantBy: by,
      source:
        'SIAM, carte regroupée ' +
        (variant === 'allen' ? 'All_lab_Allen (cortex de l’atlas Allen)' : 'All_lab_AssN (cortex BrainCOLOR)') +
        ' : gyrus de SIAM, régions de Desikan départagées par le gabarit',
      cortexVoxels: nCtx,
      lesionCm3: +((lesion * (vox || 1)) / 1000).toFixed(1),
      unmapped: Array.from(unknown.keys()).slice(0, 20),
    };
    return { kind: 'siam', tissue, labelsIn, cortex, cand, info };
  }

  /** carte des 8 tissus de SIAM (-r none) → tissus du modèle (1 LCR, 2 SG, 3 SB) */
  function fromTissue(R, N3) {
    const TO = [0, 2, 2, 2, 3, 2, 1, 0, 0],
      tissue = new Uint8Array(N3);
    for (let o = 0; o < N3; o++) {
      const v = Math.round(R[o]);
      if (v > 0 && v < 9) tissue[o] = TO[v];
    }
    return {
      kind: 'tissue',
      tissue,
      info: { kind: 'tissue', source: 'SIAM, carte des tissus (sans régions) : étiquettes à partir du gabarit' },
    };
  }

  /** cortex : étiquette du gabarit gardée si elle est une région de Desikan possible pour le gyrus SIAM du voxel,
   *  sinon la région possible la plus fréquente dans ce gyrus (première de la liste à défaut). En place. */
  function refine(labels, cortex, cand) {
    const freq = new Map();
    for (let o = 0; o < cortex.length; o++) {
      const s = cortex[o];
      if (!s) continue;
      const c = cand[s];
      if (!c || !c.length) continue;
      const l = labels[o];
      if (c.includes(l)) {
        let f = freq.get(s);
        if (!f) freq.set(s, (f = new Map()));
        f.set(l, (f.get(l) || 0) + 1);
      }
    }
    const best = {};
    for (const s in cand) {
      const f = freq.get(+s);
      let b = cand[s][0],
        bn = -1;
      if (f) for (const [l, n] of f) if (n > bn) ((bn = n), (b = l));
      best[s] = b;
    }
    let kept = 0,
      moved = 0,
      filled = 0;
    for (let o = 0; o < cortex.length; o++) {
      const s = cortex[o];
      if (!s) continue;
      const c = cand[s];
      if (!c || !c.length) continue;
      const l = labels[o];
      if (c.includes(l)) kept++;
      else {
        if (l) moved++;
        else filled++;
        labels[o] = best[s];
      }
    }
    return { kept, moved, filled };
  }

  SV.Siam = { table, target, isSiamName, variantOf, fromLabels, fromTissue, refine, CAND };
});
