"""
Nichos de prospecção de Franca-SP, organizados em etapas.

Cada etapa tem:
  - cnaes: códigos CNAE para o Fichário (Receita Federal)
  - maps:  termos de busca para o scraper do Google Maps (Apify)

Usado por fichario_cnpj_manager.py (--segmento <etapa>) e apify_google_maps.py (--etapa <etapa>).
"""

ETAPAS = {
    "auto": {
        "nome": "Automotivo",
        "cnaes": [
            ("4520-0/01", "Oficinas mecânicas"),
            ("4520-0/02", "Funilaria e pintura"),
            ("4520-0/03", "Auto elétrica"),
            ("4520-0/05", "Lava-jato e estética automotiva"),
            ("4530-7/03", "Autopeças"),
            ("4530-7/05", "Pneus e rodas"),
            ("4541-2/06", "Peças para motos"),
            ("4511-1/02", "Veículos usados"),
        ],
        "maps": [
            "funilaria e pintura", "oficina mecânica", "auto center", "autopeças", "loja de pneus",
            "auto elétrica", "lava rápido", "estética automotiva", "moto peças", "oficina de motos",
            "loja de veículos seminovos", "insulfilm e som automotivo", "retífica de motores",
        ],
    },
    "motos_eletricas": {
        "nome": "Motos, scooters e bikes elétricas",
        "cnaes": [
            ("4541-2/03", "Motos e motonetas novas"),
            ("4763-6/03", "Bicicletas e triciclos"),
        ],
        "maps": ["loja de motos elétricas", "scooter elétrica", "bicicleta elétrica"],
    },
    "casa_construcao": {
        "nome": "Casa, móveis e construção",
        "cnaes": [
            ("3101-2/00", "Fabricação de móveis planejados"),
            ("4754-7/01", "Lojas de móveis"),
            ("4754-7/02", "Colchões"),
            ("4744-0/99", "Materiais de construção"),
            ("4744-0/01", "Ferragens"),
            ("4743-1/00", "Vidraçarias"),
            ("4741-5/00", "Tintas"),
            ("4742-3/00", "Material elétrico"),
            ("2391-5/03", "Marmorarias"),
            ("2512-8/00", "Serralherias e esquadrias"),
            ("4759-8/99", "Utilidades e decoração"),
        ],
        "maps": [
            "móveis planejados", "marcenaria", "loja de móveis", "loja de colchões",
            "material de construção", "vidraçaria", "serralheria", "marmoraria", "loja de tintas",
            "material elétrico", "loja de iluminação", "pisos e revestimentos", "gesso e drywall",
            "loja de decoração", "persianas e cortinas",
        ],
    },
    "saude": {
        "nome": "Saúde e estética",
        "cnaes": [
            ("8630-5/04", "Clínicas odontológicas"),
            ("8630-5/03", "Consultórios médicos"),
            ("9602-5/02", "Estética"),
            ("8650-0/04", "Fisioterapia"),
            ("4774-1/00", "Óticas"),
            ("4771-7/01", "Farmácias"),
            ("4771-7/02", "Farmácias de manipulação"),
        ],
        "maps": [
            "dentista", "clínica odontológica", "clínica de estética", "harmonização facial",
            "fisioterapia", "clínica médica", "ótica", "farmácia", "farmácia de manipulação",
            "laboratório de análises clínicas", "psicólogo", "nutricionista",
        ],
    },
    "beleza": {
        "nome": "Beleza",
        "cnaes": [
            ("9602-5/01", "Salões de beleza e barbearias"),
            ("4772-5/00", "Cosméticos e perfumaria"),
        ],
        "maps": [
            "salão de beleza", "barbearia", "manicure e pedicure", "design de sobrancelhas",
            "depilação", "loja de cosméticos", "estúdio de tatuagem", "extensão de cílios",
        ],
    },
    "alimentacao": {
        "nome": "Alimentação",
        "cnaes": [
            ("5611-2/01", "Restaurantes"),
            ("5611-2/03", "Lanchonetes"),
            ("5611-2/04", "Bares"),
            ("4721-1/02", "Padarias"),
            ("4721-1/04", "Doces e confeitaria"),
            ("4722-9/01", "Açougues"),
            ("4723-7/00", "Bebidas e adegas"),
            ("4724-5/00", "Hortifruti"),
            ("4712-1/00", "Mercados de bairro"),
        ],
        "maps": [
            "restaurante", "pizzaria", "hamburgueria", "lanchonete", "padaria", "cafeteria",
            "sorveteria", "açaí", "açougue", "adega", "distribuidora de bebidas", "doceria",
            "mercado", "hortifruti", "bar", "comida japonesa", "marmitaria",
        ],
    },
    "moda": {
        "nome": "Moda e acessórios",
        "cnaes": [
            ("4781-4/00", "Roupas"),
            ("4782-2/01", "Calçados"),
            ("4782-2/02", "Bolsas e acessórios de couro"),
            ("4783-1/01", "Joalherias"),
            ("4783-1/02", "Bijuterias"),
            ("4763-6/02", "Artigos esportivos"),
        ],
        "maps": [
            "loja de roupas", "loja de calçados", "boutique", "loja de roupas infantis",
            "moda íntima", "joalheria", "relojoaria", "semijoias", "loja de bolsas",
            "artigos esportivos", "moda fitness", "loja de roupas masculinas",
        ],
    },
    "servicos_varejo": {
        "nome": "Serviços e varejo",
        "cnaes": [
            ("4789-0/04", "Pet shops"),
            ("7500-1/00", "Veterinárias"),
            ("9313-1/00", "Academias"),
            ("4752-1/00", "Celulares"),
            ("4751-2/01", "Informática"),
            ("4761-0/03", "Papelarias"),
            ("4763-6/01", "Brinquedos"),
            ("4789-0/02", "Floriculturas"),
            ("9601-7/01", "Lavanderias"),
            ("8599-6/01", "Autoescolas"),
            ("5510-8/01", "Hotéis"),
        ],
        "maps": [
            "pet shop", "clínica veterinária", "academia", "loja de celulares",
            "assistência técnica de celular", "loja de informática", "papelaria", "loja de presentes",
            "floricultura", "lavanderia", "autoescola", "gráfica rápida", "chaveiro", "hotel",
            "loja de brinquedos", "loja de eletrônicos",
        ],
    },
}

ORDEM = ["auto", "motos_eletricas", "casa_construcao", "saude", "beleza", "alimentacao", "moda", "servicos_varejo"]
