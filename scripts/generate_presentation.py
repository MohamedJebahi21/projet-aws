import os
import pptx
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE

def create_presentation():
    prs = pptx.Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # Couleurs du thème CineTrekker
    BG_COLOR = RGBColor(15, 23, 42)       # Slate 900
    CARD_BG = RGBColor(30, 41, 59)        # Slate 800
    CARD_BORDER = RGBColor(51, 65, 85)    # Slate 700
    TEXT_LIGHT = RGBColor(248, 250, 252)  # Slate 50
    TEXT_MUTED = RGBColor(148, 163, 184)  # Slate 400
    RED_ACCENT = RGBColor(229, 9, 20)     # Netflix/Cine Red
    BLUE_ACCENT = RGBColor(56, 189, 248)  # Sky 400
    GREEN_ACCENT = RGBColor(34, 197, 94)  # Emerald 500
    GOLD_ACCENT = RGBColor(245, 158, 11)  # Amber 500
    # Couleurs épurées et lisibles
    BG_COLOR = RGBColor(15, 23, 42)       # Bleu nuit sombre
    CARD_BG = RGBColor(30, 41, 59)        # Carte gris-bleu
    CARD_BORDER = RGBColor(51, 65, 85)    # Bordure sobre
    TEXT_LIGHT = RGBColor(248, 250, 252)  # Blanc cassé
    TEXT_MUTED = RGBColor(203, 213, 225)  # Gris clair très lisible
    RED_ACCENT = RGBColor(229, 9, 20)     # Rouge ciné
    BLUE_ACCENT = RGBColor(56, 189, 248)  # Bleu ciel
    GREEN_ACCENT = RGBColor(34, 197, 94)  # Vert
    GOLD_ACCENT = RGBColor(245, 158, 11)  # Jaune doré

    img_arch = 'C:/Users/user/.gemini/antigravity/brain/2da1301e-79e4-4858-a49c-1e542f9c7b2d/.user_uploaded/media_1795085391611_2414453f.png'
    img_seq = 'C:/Users/user/.gemini/antigravity/brain/2da1301e-79e4-4858-a49c-1e542f9c7b2d/.user_uploaded/media_1795085391629_48044331.png'
    img_class = 'C:/Users/user/.gemini/antigravity/brain/2da1301e-79e4-4858-a49c-1e542f9c7b2d/.user_uploaded/media_1795085391634_25f0791e.png'
    img_usecase = 'C:/Users/user/.gemini/antigravity/brain/2da1301e-79e4-4858-a49c-1e542f9c7b2d/.user_uploaded/media_1795085569447_1de4df1f.jpg'

    def apply_bg(slide):
        bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height)
        bg.fill.solid()
        bg.fill.fore_color.rgb = BG_COLOR
        bg.line.fill.background()
        return bg

    def add_header(slide, title_text, category_text="PROJET ARCHITECTURE AWS 3-TIERS"):
        # Category Pill
        cat_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(11.7), Inches(0.4))
        tf_cat = cat_box.text_frame
        tf_cat.word_wrap = True
        tf_cat.margin_left = tf_cat.margin_right = tf_cat.margin_top = tf_cat.margin_bottom = 0
        p_cat = tf_cat.paragraphs[0]
        p_cat.text = category_text.upper()
        p_cat.font.size = Pt(11)
        p_cat.font.bold = True
        p_cat.font.color.rgb = RED_ACCENT

        # Title
        title_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.75), Inches(11.7), Inches(0.8))
        tf = title_box.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        p = tf.paragraphs[0]
        p.text = title_text
        p.font.size = Pt(24)
        p.font.bold = True
        p.font.color.rgb = TEXT_LIGHT

    # ==========================================
    # SLIDE 1 : TITRE
    # ==========================================
    s1 = prs.slides.add_slide(blank_layout)
    apply_bg(s1)

    # Accent decorative bar
    bar = s1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(2.2), Inches(0.8), Inches(0.1))
    bar.fill.solid()
    bar.fill.fore_color.rgb = RED_ACCENT
    bar.line.fill.background()

    tb1 = s1.shapes.add_textbox(Inches(0.8), Inches(2.5), Inches(11.7), Inches(3.2))
    tf1 = tb1.text_frame
    tf1.word_wrap = True
    
    p1 = tf1.paragraphs[0]
    p1.text = "CineTrekker"
    p1.font.size = Pt(46)
    p1.font.bold = True
    p1.font.color.rgb = TEXT_LIGHT

    p2 = tf1.add_paragraph()
    p2.text = "Architecture Cloud AWS 3-Tiers : Haute Disponibilité, Sécurité & Évolutions"
    p2.text = "Architecture Cloud AWS 3-Tiers : Résilience, Sécurité & Évolutions"
    p2.font.size = Pt(22)
    p2.font.color.rgb = BLUE_ACCENT
    p2.space_before = Pt(10)

    p3 = tf1.add_paragraph()
    p3.text = "Présentation des modifications d'infrastructure (NAT Gateway, RDS Multi-AZ Standby) & Modélisation UML"
    p3.text = "Présentation simple des modifications d'infrastructure et des diagrammes de conception"
    p3.font.size = Pt(14)
    p3.font.color.rgb = TEXT_MUTED
    p3.space_before = Pt(20)

    # Tag info
    infobox = s1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(5.8), Inches(11.7), Inches(0.9))
    infobox.fill.solid()
    infobox.fill.fore_color.rgb = CARD_BG
    infobox.line.color.rgb = CARD_BORDER
    tf_info = infobox.text_frame
    p_info = tf_info.paragraphs[0]
    p_info.text = "Auteur : Mohamed Jebahi  |  Projet Cloud AWS Academy  |  Région : us-east-1 Multi-AZ"
    p_info.text = "Projet Cloud AWS  |  Application Web Streaming  |  Région : us-east-1"
    p_info.font.size = Pt(13)
    p_info.font.color.rgb = TEXT_LIGHT
    p_info.alignment = PP_ALIGN.CENTER

    # ==========================================
    # SLIDE 2 : ARCHITECTURE GLOBALE AWS (Image 1)
    # ==========================================
    s2 = prs.slides.add_slide(blank_layout)
    apply_bg(s2)
    add_header(s2, "1. Architecture AWS 3-Tiers Globale (Vue d'ensemble)", "INFRASTRUCTURE CLOUD")
    add_header(s2, "1. L'Architecture Globale sur AWS", "VUE D'ENSEMBLE")

    # Image à gauche
    if os.path.exists(img_arch):
        s2.shapes.add_picture(img_arch, Inches(0.8), Inches(1.6), width=Inches(7.8))

    # Carte descriptive à droite
    card2 = s2.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(8.8), Inches(1.6), Inches(3.7), Inches(5.3))
    card2.fill.solid()
    card2.fill.fore_color.rgb = CARD_BG
    card2.line.color.rgb = CARD_BORDER
    tf2 = card2.text_frame
    tf2.word_wrap = True
    tf2.margin_left = tf2.margin_right = tf2.margin_top = tf2.margin_bottom = Inches(0.25)

    p = tf2.paragraphs[0]
    p.text = "Les 3 Piliers de l'Architecture"
    p.text = "Les 3 Niveaux Simples"
    p.font.size = Pt(16)
    p.font.bold = True
    p.font.color.rgb = RED_ACCENT

    items_s2 = [
        ("Niveau 1 - Public (Web)", "ALB (Application Load Balancer) multi-AZ qui reçoit le trafic HTTPS des utilisateurs via l'Internet Gateway."),
        ("Niveau 2 - Privé Applicatif", "Auto Scaling Group avec 2 instances EC2 réparties sur us-east-1a et us-east-1b. Aucune IP publique."),
        ("Niveau 3 - Privé Données", "RDS PostgreSQL en réplication synchrone Multi-AZ + S3 Gateway Endpoint pour le stockage des médias.")
        ("Niveau 1 : Public", "L'ALB (Load Balancer) reçoit les visiteurs depuis Internet et le NAT Gateway permet aux serveurs de sortir sur Internet en toute sécurité."),
        ("Niveau 2 : Serveurs Privés", "Les serveurs EC2 font tourner le site web (React + Node.js). Ils sont cachés sans adresse IP publique pour ne pas être attaqués."),
        ("Niveau 3 : Base de données", "La base PostgreSQL stocke les données des utilisateurs, avec une copie de secours dans un 2ème datacenter.")
    ]
    for title, desc in items_s2:
        p_t = tf2.add_paragraph()
        p_t.text = f"• {title} :"
        p_t.font.bold = True
        p_t.font.size = Pt(12)
        p_t.font.color.rgb = BLUE_ACCENT
        p_t.space_before = Pt(10)

        p_d = tf2.add_paragraph()
        p_d.text = desc
        p_d.font.size = Pt(11)
        p_d.font.color.rgb = TEXT_MUTED

    # ==========================================
    # SLIDE 3 : MODIFICATIONS APPORTÉES & JUSTIFICATIONS
    # SLIDE 3 : MODIFICATIONS APPORTÉES (SIMPLE & CLAIR)
    # ==========================================
    s3 = prs.slides.add_slide(blank_layout)
    apply_bg(s3)
    add_header(s3, "2. Modifications Majeures Apportées & Justifications", "ÉVOLUTION DE L'INFRASTRUCTURE")
    add_header(s3, "2. Les Modifications Récentes Apportées", "ÉVOLUTIONS DE L'INFRASTRUCTURE")

    col_w = Inches(3.75)
    gap = Inches(0.3)
    top_pos = Inches(1.6)
    h_pos = Inches(5.3)

    # Box 1 : NAT Gateway
    # Colonne 1 : NAT Gateway vs EC2 NAT
    c1 = s3.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), top_pos, col_w, h_pos)
    c1.fill.solid()
    c1.fill.fore_color.rgb = CARD_BG
    c1.line.color.rgb = CARD_BORDER
    t1 = c1.text_frame
    t1.word_wrap = True
    t1.margin_left = t1.margin_right = t1.margin_top = t1.margin_bottom = Inches(0.25)

    p = t1.paragraphs[0]
    p.text = "1. Remplacement EC2 NAT par un NAT Gateway"
    p.font.size = Pt(15)
    p.text = "1. Remplacement de l'EC2 NAT par le NAT Gateway"
    p.font.size = Pt(14)
    p.font.bold = True
    p.font.color.rgb = GREEN_ACCENT

    points_c1 = [
        ("Avant :", "Une instance EC2 personnalisée assurait le routage NAT (bricolage manuel, goulot d'étranglement, OS à maintenir)."),
        ("Après :", "AWS Managed NAT Gateway avec son Elastic IP dédiée dans le sous-réseau public de l'AZ us-east-1a."),
        ("Pourquoi ce choix :", "Élimine le point unique de panne (SPOF), gère automatiquement la bande passante jusqu'à 100 Gbps, et zéro maintenance système."),
        ("Optimisation Coût :", "1 seul NAT Gateway partagé entre us-east-1a et us-east-1b pour économiser les crédits AWS Learner Lab.")
        ("Pourquoi ce changement ?", "Avant, on utilisait une simple machine EC2 pour faire le NAT."),
        ("Le problème de l'EC2 NAT :", "Impossible à faire scaler ! Si le trafic augmente, une seule EC2 ne suffit plus. Et on ne peut pas en mettre plusieurs facilement car il y a un gros problème de routage (la table de routage ne peut pointer que vers une seule EC2 à la fois)."),
        ("L'avantage du NAT Gateway :", "Il est géré à 100% par AWS. Il s'agrandit tout seul selon le trafic sans aucun problème de routage."),
        ("Économie de coût :", "Un seul NAT Gateway partagé pour éviter de payer en double.")
    ]
    for lbl, txt in points_c1:
        p_lbl = t1.add_paragraph()
        p_lbl.text = lbl
        p_lbl.font.bold = True
        p_lbl.font.size = Pt(12)
        p_lbl.font.size = Pt(11)
        p_lbl.font.color.rgb = TEXT_LIGHT
        p_lbl.space_before = Pt(8)
        p_lbl.space_before = Pt(7)
        p_txt = t1.add_paragraph()
        p_txt.text = txt
        p_txt.font.size = Pt(11)
        p_txt.font.size = Pt(10)
        p_txt.font.color.rgb = TEXT_MUTED

    # Box 2 : RDS Multi-AZ Standby
    # Colonne 2 : Standby RDS Multi-AZ
    c2 = s3.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8) + col_w + gap, top_pos, col_w, h_pos)
    c2.fill.solid()
    c2.fill.fore_color.rgb = CARD_BG
    c2.line.color.rgb = CARD_BORDER
    t2 = c2.text_frame
    t2.word_wrap = True
    t2.margin_left = t2.margin_right = t2.margin_top = t2.margin_bottom = Inches(0.25)

    p = t2.paragraphs[0]
    p.text = "2. Ajout du Standby Multi-AZ sur RDS"
    p.font.size = Pt(15)
    p.text = "2. Ajout du Standby sur la Base de Données"
    p.font.size = Pt(14)
    p.font.bold = True
    p.font.color.rgb = BLUE_ACCENT

    points_c2 = [
        ("Avant :", "Base de données RDS PostgreSQL isolée dans une seule zone de disponibilité (us-east-1a)."),
        ("Après :", "Déploiement RDS Multi-AZ avec un réplica synchrone STANDBY dans l'AZ us-east-1b."),
        ("Pourquoi ce choix :", "Haute Disponibilité (High Availability). Si le datacenter 1a s'arrête, bascule automatique (Failover) en < 60s vers 1b."),
        ("Zéro Perte :", "Réplication synchrone permanente entre Primary et Standby (RPO = 0, RTO < 60s).")
        ("Pourquoi ce changement ?", "Avant, la base de données était seule dans le datacenter A (us-east-1a). Si ce datacenter tombait en panne, tout le site s'arrêtait."),
        ("Ce qu'on a fait :", "On a activé le Multi-AZ. AWS a créé une 2ème base de secours (le Standby) dans un autre datacenter séparé (us-east-1b)."),
        ("Comment ça marche :", "Toutes les données sont copiées en direct (réplication synchrone)."),
        ("En cas de panne :", "La 2ème base prend le relais automatiquement en moins d'une minute sans perdre une seule donnée.")
    ]
    for lbl, txt in points_c2:
        p_lbl = t2.add_paragraph()
        p_lbl.text = lbl
        p_lbl.font.bold = True
        p_lbl.font.size = Pt(12)
        p_lbl.font.size = Pt(11)
        p_lbl.font.color.rgb = TEXT_LIGHT
        p_lbl.space_before = Pt(8)
        p_lbl.space_before = Pt(7)
        p_txt = t2.add_paragraph()
        p_txt.text = txt
        p_txt.font.size = Pt(11)
        p_txt.font.size = Pt(10)
        p_txt.font.color.rgb = TEXT_MUTED

    # Box 3 : Test de Charge & Auto Scaling
    # Colonne 3 : Test de charge Auto Scaling
    c3 = s3.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8) + (col_w + gap) * 2, top_pos, col_w, h_pos)
    c3.fill.solid()
    c3.fill.fore_color.rgb = CARD_BG
    c3.line.color.rgb = CARD_BORDER
    t3 = c3.text_frame
    t3.word_wrap = True
    t3.margin_left = t3.margin_right = t3.margin_top = t3.margin_bottom = Inches(0.25)

    p = t3.paragraphs[0]
    p.text = "3. Test de Charge & Validation Auto Scaling"
    p.font.size = Pt(15)
    p.text = "3. Test de Charge pour Vérifier l'Auto Scaling"
    p.font.size = Pt(14)
    p.font.bold = True
    p.font.color.rgb = GOLD_ACCENT

    points_c3 = [
        ("Objectif :", "Prouver concrètement au jury que l'Auto Scaling Group (ASG) réagit aux pics d'affluence."),
        ("Script Automatisé :", "LANCER_TEST_DE_CHARGE.bat simule 40 à 100 utilisateurs simultanés en bombardant l'ALB public."),
        ("Déclenchement :", "Surcharge CPU (> 10%) et trafic (> 50 req/cible/min) détectés en direct par CloudWatch."),
        ("Preuve Réelle :", "AWS commande l'ajout d'une 3ème instance EC2 (passant de 2 à 3 instances InService) sans coupure.")
        ("Pourquoi ce test ?", "Pour prouver concrètement que l'Auto Scaling fonctionne et qu'AWS crée bien de nouvelles machines."),
        ("Le test :", "On a créé un script simple qu'on lance depuis le Bureau. On choisit le nombre d'utilisateurs et la durée."),
        ("Ce qui se passe :", "Le script simule plein de visiteurs en même temps sur le site. Les 2 serveurs de départ saturent."),
        ("Le résultat :", "AWS détecte la charge et oblige l'Auto Scaling à créer automatiquement une 3ème instance EC2 pour absorber le trafic.")
    ]
    for lbl, txt in points_c3:
        p_lbl = t3.add_paragraph()
        p_lbl.text = lbl
        p_lbl.font.bold = True
        p_lbl.font.size = Pt(12)
        p_lbl.font.size = Pt(11)
        p_lbl.font.color.rgb = TEXT_LIGHT
        p_lbl.space_before = Pt(8)
        p_lbl.space_before = Pt(7)
        p_txt = t3.add_paragraph()
        p_txt.text = txt
        p_txt.font.size = Pt(11)
        p_txt.font.size = Pt(10)
        p_txt.font.color.rgb = TEXT_MUTED

    # ==========================================
    # SLIDE 4 : DIAGRAMME DE SÉQUENCE UML (Image 2)
    # ==========================================
    s4 = prs.slides.add_slide(blank_layout)
    apply_bg(s4)
    add_header(s4, "3. Diagramme de Séquence UML — Recherche & Consultation", "CONCEPTION LOGICIELLE")
    add_header(s4, "3. Diagramme de Séquence — Recherche d'un Film", "CONCEPTION LOGICIELLE")

    if os.path.exists(img_seq):
        s4.shapes.add_picture(img_seq, Inches(0.8), Inches(1.6), width=Inches(7.8))

    card4 = s4.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(8.8), Inches(1.6), Inches(3.7), Inches(5.3))
    card4.fill.solid()
    card4.fill.fore_color.rgb = CARD_BG
    card4.line.color.rgb = CARD_BORDER
    tf4 = card4.text_frame
    tf4.word_wrap = True
    tf4.margin_left = tf4.margin_right = tf4.margin_top = tf4.margin_bottom = Inches(0.25)

    p = tf4.paragraphs[0]
    p.text = "Flux des Données 3-Tiers"
    p.text = "Comment voyage la requête"
    p.font.size = Pt(16)
    p.font.bold = True
    p.font.color.rgb = RED_ACCENT

    seq_steps = [
        ("1. Requête Client", "L'utilisateur lance une recherche depuis l'interface Frontend React."),
        ("2. Routage ALB", "L'Application Load Balancer répartit la requête vers une instance EC2 saine du pool privé."),
        ("3. Traitement Backend", "Le serveur Node.js valide les paramètres et interroge la base PostgreSQL en sous-réseau privé."),
        ("4. Médias & Fichiers S3", "Récupération optimisée des images et affiches via le Gateway Endpoint S3 privé."),
        ("5. Réponse Synchrone", "Génération du JSON structuré et affichage dynamique côté client.")
        ("1. Clic utilisateur", "L'utilisateur tape le nom d'un film sur le site React."),
        ("2. Répartition par l'ALB", "Le Load Balancer envoie la demande au serveur le moins chargé."),
        ("3. Recherche en Base", "Le serveur Node.js demande les infos à la base PostgreSQL privée."),
        ("4. Récupération des images", "Les affiches et images sont récupérées sur S3 sans sortir sur Internet."),
        ("5. Affichage", "Le film s'affiche instantanément à l'écran.")
    ]
    for step, desc in seq_steps:
        p_s = tf4.add_paragraph()
        p_s.text = step
        p_s.font.bold = True
        p_s.font.size = Pt(12)
        p_s.font.color.rgb = BLUE_ACCENT
        p_s.space_before = Pt(8)
        p_d = tf4.add_paragraph()
        p_d.text = desc
        p_d.font.size = Pt(11)
        p_d.font.color.rgb = TEXT_MUTED

    # ==========================================
    # SLIDE 5 : DIAGRAMME DE CLASSES UML (Image 3)
    # ==========================================
    s5 = prs.slides.add_slide(blank_layout)
    apply_bg(s5)
    add_header(s5, "4. Diagramme de Classes UML — Modèle Métier", "CONCEPTION LOGICIELLE")
    add_header(s5, "4. Diagramme de Classes — Modèle de Données", "CONCEPTION LOGICIELLE")

    if os.path.exists(img_class):
        s5.shapes.add_picture(img_class, Inches(0.8), Inches(1.6), width=Inches(7.8))

    card5 = s5.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(8.8), Inches(1.6), Inches(3.7), Inches(5.3))
    card5.fill.solid()
    card5.fill.fore_color.rgb = CARD_BG
    card5.line.color.rgb = CARD_BORDER
    tf5 = card5.text_frame
    tf5.word_wrap = True
    tf5.margin_left = tf5.margin_right = tf5.margin_top = tf5.margin_bottom = Inches(0.25)

    p = tf5.paragraphs[0]
    p.text = "Structure des Données"
    p.text = "Structure Simple"
    p.font.size = Pt(16)
    p.font.bold = True
    p.font.color.rgb = RED_ACCENT

    class_items = [
        ("Classe Abstraite « Media »", "Facteur commun (id, titre, description, dateSortie, image) spécialisé en Film (durée, classification) et Série (saisons, épisodes)."),
        ("Utilisateur & Listes", "Un Utilisateur possède 0..* Listes Personnelles (Watchlist, Déjà vu) composées d'Éléments ordonnés."),
        ("Enrichissement & Recommandations", "Association aux Genres, Bandes-Annonces et moteur de Recommandation basé sur un score de pertinence.")
        ("La classe Média :", "C'est la base de tout. Un média peut être un Film (avec sa durée) ou une Série (avec ses saisons et épisodes)."),
        ("L'Utilisateur et ses Listes :", "Chaque utilisateur peut créer ses listes personnalisées : les films qu'il veut voir (Watchlist) et les films déjà vus."),
        ("Recommandations et Genres :", "Permet de classer par genre (Action, Sci-Fi) et de proposer des films similaires selon les goûts.")
    ]
    for it, desc in class_items:
        p_it = tf5.add_paragraph()
        p_it.text = it
        p_it.font.bold = True
        p_it.font.size = Pt(12)
        p_it.font.color.rgb = GREEN_ACCENT
        p_it.space_before = Pt(10)
        p_d = tf5.add_paragraph()
        p_d.text = desc
        p_d.font.size = Pt(11)
        p_d.font.color.rgb = TEXT_MUTED

    # ==========================================
    # SLIDE 6 : DIAGRAMME DES CAS D'UTILISATION (Image 4)
    # ==========================================
    s6 = prs.slides.add_slide(blank_layout)
    apply_bg(s6)
    add_header(s6, "5. Diagramme de Cas d'Utilisation UML — Acteurs & Fonctionnalités", "ANALYSE DES BESOINS")
    add_header(s6, "5. Diagramme des Cas d'Utilisation — Ce que font les utilisateurs", "ANALYSE DES BESOINS")

    if os.path.exists(img_usecase):
        s6.shapes.add_picture(img_usecase, Inches(0.8), Inches(1.6), width=Inches(4.5))

    card6 = s6.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(5.6), Inches(1.6), Inches(6.9), Inches(5.3))
    card6.fill.solid()
    card6.fill.fore_color.rgb = CARD_BG
    card6.line.color.rgb = CARD_BORDER
    tf6 = card6.text_frame
    tf6.word_wrap = True
    tf6.margin_left = tf6.margin_right = tf6.margin_top = tf6.margin_bottom = Inches(0.3)

    p = tf6.paragraphs[0]
    p.text = "Séparation des Rôles & Sécurité des Accès"
    p.text = "Deux types d'utilisateurs"
    p.font.size = Pt(16)
    p.font.bold = True
    p.font.color.rgb = RED_ACCENT

    uc_blocks = [
        ("Acteur : Visiteur (Non Connecté)", [
            "Explorer le catalogue des films et séries populaires.",
            "Effectuer des recherches par mots-clés, genres ou années.",
            "Consulter les fiches détaillées et bandes-annonces.",
            "S'inscrire ou se connecter pour débloquer les fonctionnalités avancées."
        ("Le Visiteur (Pas encore connecté) :", [
            "Peut parcourir le catalogue de films et séries.",
            "Peut chercher des films par titre ou par genre.",
            "Peut voir les bandes-annonces et les résumés.",
            "Peut créer un compte ou se connecter."
        ]),
        ("Acteur : Membre Connecté (Droits Étendus)", [
            "Gérer sa Watchlist personnelle et marquer des titres comme 'Vus'.",
            "Créer des listes personnalisées thématiques.",
            "Suivre des séries et recevoir des notifications d'épisodes.",
            "Synchronisation automatique et sécurisée en base PostgreSQL via l'API."
        ("Le Membre connecté (Accès complet) :", [
            "Peut enregistrer des films dans sa Watchlist.",
            "Peut cocher les films déjà regardés.",
            "Peut créer ses propres listes de films préférés.",
            "Ses données sont sauvegardées en direct dans la base de données PostgreSQL."
        ])
    ]
    for act, subitems in uc_blocks:
        p_a = tf6.add_paragraph()
        p_a.text = act
        p_a.font.bold = True
        p_a.font.size = Pt(13)
        p_a.font.color.rgb = BLUE_ACCENT
        p_a.space_before = Pt(12)
        for s in subitems:
            p_s = tf6.add_paragraph()
            p_s.text = f"  ✓  {s}"
            p_s.font.size = Pt(11)
            p_s.font.color.rgb = TEXT_MUTED
            p_s.space_before = Pt(3)

    # ==========================================
    # SLIDE 7 : SYNTHÈSE DE L'AVANCEMENT & CONCLUSION
    # SLIDE 7 : CONCLUSION & BILAN
    # ==========================================
    s7 = prs.slides.add_slide(blank_layout)
    apply_bg(s7)
    add_header(s7, "6. Bilan d'Avancement & Points Forts du Projet", "CONCLUSION & SOUTENANCE")
    add_header(s7, "6. Bilan & Points Clés du Projet", "CONCLUSION")

    w_box = Inches(5.6)
    h_box = Inches(2.4)

    boxes = [
        (Inches(0.8), Inches(1.6), "Haute Disponibilité Multi-AZ Validée", 
         "ALB public multi-zones, Auto Scaling Group (min 2, max 4) et RDS PostgreSQL Multi-AZ avec Standby synchrone. Tolérance totale aux pannes matérielles.", GREEN_ACCENT),
        (Inches(6.9), Inches(1.6), "Sécurité 3-Tiers Stricte", 
         "Aucun composant applicatif ou base de données n'a d'IP publique. Sortie Internet sécurisée par NAT Gateway managé et S3 Gateway Endpoint privé.", BLUE_ACCENT),
        (Inches(0.8), Inches(4.3), "Élasticité & Test de Charge Opérationnels", 
         "Création automatique d'une 3ème instance sous forte charge (LANCER_TEST_DE_CHARGE.bat) démontrée en direct via CloudWatch Alarms.", GOLD_ACCENT),
        (Inches(6.9), Inches(4.3), "Infrastructure as Code (Terraform)", 
         "100% de l'architecture déployable et détruisable en une seule commande via Terraform (LANCER_DEPLOY_AWS.bat / LANCER_DESTROY_AWS.bat).", RED_ACCENT)
        (Inches(0.8), Inches(1.6), "Résistant aux pannes (Multi-AZ)", 
         "Si un datacenter entier d'AWS tombe en panne, le deuxième prend le relais immédiatement pour les serveurs et la base de données. Le site ne s'arrête jamais.", GREEN_ACCENT),
        (Inches(6.9), Inches(1.6), "Sécurité Maximale", 
         "Les serveurs et la base de données n'ont aucune adresse IP publique. Personne ne peut les attaquer depuis Internet.", BLUE_ACCENT),
        (Inches(0.8), Inches(4.3), "Élastique et Automatique", 
         "Quand il y a du monde sur le site, AWS crée automatiquement de nouveaux serveurs (testé et validé avec notre script de test de charge).", GOLD_ACCENT),
        (Inches(6.9), Inches(4.3), "100% Automatisé avec Terraform", 
         "Toute l'infrastructure est codée en Terraform : elle se déploie et se détruit proprement en une seule commande.", RED_ACCENT)
    ]

    for left, top, b_title, b_desc, col in boxes:
        bx = s7.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, w_box, h_box)
        bx.fill.solid()
        bx.fill.fore_color.rgb = CARD_BG
        bx.line.color.rgb = CARD_BORDER
        t_bx = bx.text_frame
        t_bx.word_wrap = True
        t_bx.margin_left = t_bx.margin_right = t_bx.margin_top = t_bx.margin_bottom = Inches(0.2)

        p_t = t_bx.paragraphs[0]
        p_t.text = b_title
        p_t.font.size = Pt(14)
        p_t.font.bold = True
        p_t.font.color.rgb = col

        p_d = t_bx.add_paragraph()
        p_d.text = b_desc
        p_d.font.size = Pt(11)
        p_d.font.color.rgb = TEXT_MUTED
        p_d.space_before = Pt(6)

    output_path = r'C:\Users\user\Desktop\Presentation_Projet_AWS_CineTrekker.pptx'
    output_path = r'C:\Users\user\Desktop\Presentation_Projet_AWS_CineTrekker_v2.pptx'
    prs.save(output_path)
    print(f'Présentation générée avec succès : {output_path}')
    print(f'Nouvelle présentation générée avec succès : {output_path}')

if __name__ == '__main__':
    create_presentation()
