// Personal Life Intelligence System v1 — studied question bank (starts empty, no personal data).
// Each option carries domain weights, discovery tags, graph nodes, an optional
// hypothesis update, and optional follow-up question ids.
const QUESTIONS = [
  {
    "id": "q01",
    "domain": "goals",
    "domains": [
      "goals",
      "money",
      "work"
    ],
    "text": "كيف هي حياتك الآن؟ وما أول شيء تريد أن تغيّره؟",
    "voi": 0.98,
    "burden": 0.35,
    "goalRel": 1.0,
    "options": [
      {
        "id": "a",
        "label": "دخلي لا يكفي، والمال أكبر ضغط عليّ",
        "weights": {
          "money": 0.95,
          "goals": 0.6
        },
        "tags": [
          "money-pressure",
          "problem",
          "goal"
        ],
        "nodes": [
          {
            "label": "ضغط مالي",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-money-pressure",
          "delta": 0.25
        },
        "follow": [
          "q02",
          "q04"
        ]
      },
      {
        "id": "b",
        "label": "عندي عمل، لكنه لا يقدّمني",
        "weights": {
          "work": 0.95,
          "goals": 0.6
        },
        "tags": [
          "constraint",
          "goal"
        ],
        "nodes": [
          {
            "label": "عمل لا يقدّمني",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-work-stagnation",
          "delta": 0.25
        },
        "follow": [
          "q08",
          "q13"
        ]
      },
      {
        "id": "c",
        "label": "وقتي وطاقتي يضيعان بلا نتيجة",
        "weights": {
          "time": 0.9,
          "health": 0.6,
          "goals": 0.5
        },
        "tags": [
          "behaviour-gap",
          "energy",
          "habit"
        ],
        "nodes": [
          {
            "label": "ضياع الوقت والطاقة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.25
        },
        "follow": [
          "q32",
          "q20"
        ]
      },
      {
        "id": "d",
        "label": "الناس أو المكان حولي يضغطون عليّ أكثر من غيرهم",
        "weights": {
          "relationships": 0.9,
          "environment": 0.7,
          "goals": 0.5
        },
        "tags": [
          "conflict",
          "constraint"
        ],
        "nodes": [
          {
            "label": "ضغط الناس والمكان",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.25
        },
        "follow": [
          "q27",
          "q49"
        ]
      }
    ]
  },
  {
    "id": "q02",
    "domain": "money",
    "domains": [
      "money",
      "work"
    ],
    "text": "هل يكفيك دخلك؟ وهل هو ثابت؟",
    "voi": 0.92,
    "burden": 0.3,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "ثابت، لكنه أقل من حاجاتي الأساسية",
        "weights": {
          "money": 0.95,
          "work": 0.5
        },
        "tags": [
          "money-pressure",
          "constraint"
        ],
        "nodes": [
          {
            "label": "دخل لا يكفي",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-money-pressure",
          "delta": 0.22
        },
        "follow": [
          "q06",
          "q12"
        ]
      },
      {
        "id": "b",
        "label": "ليس ثابتاً، يتغيّر كل شهر",
        "weights": {
          "money": 0.9,
          "time": 0.4
        },
        "tags": [
          "risk",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "دخل متقلّب",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-income-instability",
          "delta": 0.22
        },
        "follow": [
          "q05"
        ]
      },
      {
        "id": "c",
        "label": "يكفي الأساسيات، ولا يبقى منه شيء للادخار أو التطوير",
        "weights": {
          "money": 0.85,
          "goals": 0.6
        },
        "tags": [
          "constraint",
          "goal"
        ],
        "nodes": [
          {
            "label": "لا يبقى شيء للادخار",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-no-margin",
          "delta": 0.2
        },
        "follow": [
          "q03"
        ]
      },
      {
        "id": "d",
        "label": "يكفي ويبقى منه شيء، لكن مشكلتي في تدبيره",
        "weights": {
          "money": 0.8,
          "thinking": 0.6
        },
        "tags": [
          "behaviour-gap",
          "habit"
        ],
        "nodes": [
          {
            "label": "تدبير المال",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-money-management-gap",
          "delta": 0.2
        },
        "follow": [
          "q03"
        ]
      }
    ]
  },
  {
    "id": "q03",
    "domain": "money",
    "domains": [
      "money",
      "time"
    ],
    "text": "أين يذهب مالك عادة دون أن تحسّ بقيمته؟",
    "voi": 0.88,
    "burden": 0.35,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "مصاريف صغيرة كل يوم",
        "weights": {
          "money": 0.85,
          "time": 0.3
        },
        "tags": [
          "habit",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "مصاريف صغيرة كل يوم",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-spending-leak",
          "delta": 0.22
        },
        "follow": [
          "q32"
        ]
      },
      {
        "id": "b",
        "label": "أكل وخروج أكثر مما خططت",
        "weights": {
          "money": 0.8,
          "relationships": 0.4
        },
        "tags": [
          "habit",
          "desire"
        ],
        "nodes": [
          {
            "label": "مصاريف الخروج",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-spending-leak",
          "delta": 0.18
        },
        "follow": [
          "q36"
        ]
      },
      {
        "id": "c",
        "label": "مساعدة الناس أو مصاريف العائلة",
        "weights": {
          "money": 0.85,
          "relationships": 0.7
        },
        "tags": [
          "value-family",
          "constraint"
        ],
        "nodes": [
          {
            "label": "مصاريف العائلة",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-family-obligation",
          "delta": 0.2
        },
        "follow": [
          "q28"
        ]
      },
      {
        "id": "d",
        "label": "لا أعرف بالضبط، ولا أتتبّع مصاريفي",
        "weights": {
          "money": 0.8,
          "thinking": 0.6
        },
        "tags": [
          "knowledge-gap",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "لا أتتبّع المصاريف",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.2
        },
        "follow": [
          "q41"
        ]
      }
    ]
  },
  {
    "id": "q04",
    "domain": "money",
    "domains": [
      "money",
      "thinking"
    ],
    "text": "هل عندك دين أو مصاريف ثابتة تضغط على قراراتك؟",
    "voi": 0.9,
    "burden": 0.45,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "عندي دين قريب يقيّدني",
        "weights": {
          "money": 0.95,
          "thinking": 0.5
        },
        "tags": [
          "money-pressure",
          "risk",
          "constraint"
        ],
        "nodes": [
          {
            "label": "دين قريب",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-money-pressure",
          "delta": 0.25
        },
        "follow": [
          "q43"
        ]
      },
      {
        "id": "b",
        "label": "عندي مصاريف ثابتة كل شهر تأخذ أكثر دخلي",
        "weights": {
          "money": 0.9,
          "environment": 0.4
        },
        "tags": [
          "constraint",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "مصاريف ثابتة ثقيلة",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-fixed-costs",
          "delta": 0.22
        },
        "follow": [
          "q49"
        ]
      },
      {
        "id": "c",
        "label": "لا دين كبير، لكن الخوف منه يمنعني من المخاطرة",
        "weights": {
          "money": 0.7,
          "thinking": 0.7
        },
        "tags": [
          "risk",
          "constraint"
        ],
        "nodes": [
          {
            "label": "خوف من الدين",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-risk-aversion",
          "delta": 0.2
        },
        "follow": [
          "q58"
        ]
      },
      {
        "id": "d",
        "label": "لا دين ولا مصاريف تضغط عليّ الآن",
        "weights": {
          "money": 0.6,
          "opportunities": 0.6
        },
        "tags": [
          "resource-unused",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "مال حر",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-financial-margin",
          "delta": 0.18
        },
        "follow": [
          "q55"
        ]
      }
    ]
  },
  {
    "id": "q05",
    "domain": "money",
    "domains": [
      "money",
      "health"
    ],
    "text": "إذا توقّف دخلك شهراً واحداً، ماذا سيحدث؟",
    "voi": 0.87,
    "burden": 0.4,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "سأقع في أزمة فوراً وأحتاج أن أقترض",
        "weights": {
          "money": 0.95,
          "thinking": 0.5
        },
        "tags": [
          "risk",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "لا مال محفوظ للطوارئ",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-no-safety-net",
          "delta": 0.25
        },
        "follow": [
          "q04"
        ]
      },
      {
        "id": "b",
        "label": "سأتدبّر بصعوبة وأقلّل كل شيء",
        "weights": {
          "money": 0.85,
          "environment": 0.4
        },
        "tags": [
          "constraint",
          "risk"
        ],
        "nodes": [
          {
            "label": "مال محفوظ قليل",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-no-safety-net",
          "delta": 0.15
        },
        "follow": [
          "q03"
        ]
      },
      {
        "id": "c",
        "label": "عندي مال محفوظ يكفي شهراً أو أكثر",
        "weights": {
          "money": 0.8,
          "opportunities": 0.5
        },
        "tags": [
          "resource-unused",
          "support"
        ],
        "nodes": [
          {
            "label": "مال محفوظ للطوارئ",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-financial-margin",
          "delta": 0.2
        },
        "follow": [
          "q58"
        ]
      },
      {
        "id": "d",
        "label": "عندي من يساعدني وقت الطوارئ",
        "weights": {
          "money": 0.7,
          "relationships": 0.8
        },
        "tags": [
          "support",
          "person"
        ],
        "nodes": [
          {
            "label": "مساعدة وقت الطوارئ",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.2
        },
        "follow": [
          "q26"
        ]
      }
    ]
  },
  {
    "id": "q06",
    "domain": "money",
    "domains": [
      "money",
      "work",
      "opportunities"
    ],
    "text": "ما المهارة أو الشيء عندك الذي يمكن أن يزيد دخلك؟",
    "voi": 0.94,
    "burden": 0.35,
    "goalRel": 0.95,
    "options": [
      {
        "id": "a",
        "label": "مهارة أتقنها ولا أبيعها خارج عملي",
        "weights": {
          "money": 0.9,
          "work": 0.8,
          "opportunities": 0.7
        },
        "tags": [
          "skill",
          "resource-unused",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "مهارة لا أستعملها",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.25
        },
        "follow": [
          "q09",
          "q57"
        ]
      },
      {
        "id": "b",
        "label": "وقت فراغ أو وسيلة نقل أو أدوات لا أستعملها",
        "weights": {
          "money": 0.8,
          "time": 0.7,
          "environment": 0.5
        },
        "tags": [
          "resource-unused",
          "time-block"
        ],
        "nodes": [
          {
            "label": "شيء لا أستعمله",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.22
        },
        "follow": [
          "q36"
        ]
      },
      {
        "id": "c",
        "label": "أعرف أشخاصاً يحتاجون خدمة أستطيع تقديمها",
        "weights": {
          "money": 0.8,
          "relationships": 0.8,
          "opportunities": 0.8
        },
        "tags": [
          "person",
          "opportunity",
          "skill"
        ],
        "nodes": [
          {
            "label": "معارف يمكن أن يفيدوني",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.22
        },
        "follow": [
          "q29",
          "q56"
        ]
      },
      {
        "id": "d",
        "label": "لا أرى شيئاً واضحاً بعد، وأحتاج أن أكتشفه",
        "weights": {
          "money": 0.7,
          "learning": 0.7
        },
        "tags": [
          "knowledge-gap",
          "goal"
        ],
        "nodes": [
          {
            "label": "مورد دخل لم أكتشفه",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.18
        },
        "follow": [
          "q14"
        ]
      }
    ]
  },
  {
    "id": "q07",
    "domain": "money",
    "domains": [
      "money",
      "goals"
    ],
    "text": "ما قرار المال الذي تؤجّله رغم أهميته؟",
    "voi": 0.85,
    "burden": 0.4,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "أطلب زيادة أو أغيّر عملي لزيادة الدخل",
        "weights": {
          "money": 0.9,
          "work": 0.8
        },
        "tags": [
          "goal",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "زيادة دخل مؤجلة",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.2
        },
        "follow": [
          "q08"
        ]
      },
      {
        "id": "b",
        "label": "أبدأ الادخار بانتظام ولو بمبلغ صغير",
        "weights": {
          "money": 0.85,
          "goals": 0.6
        },
        "tags": [
          "habit",
          "goal",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "ادخار بانتظام",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.2
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "c",
        "label": "أشتري أداة أو دورة تزيد دخلي لاحقاً",
        "weights": {
          "money": 0.8,
          "learning": 0.8
        },
        "tags": [
          "opportunity",
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "تعلّم مهارة",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.18
        },
        "follow": [
          "q19"
        ]
      },
      {
        "id": "d",
        "label": "لا قرار مؤجل، مشكلتي في العمل اليومي",
        "weights": {
          "money": 0.75,
          "time": 0.6
        },
        "tags": [
          "behaviour-gap",
          "habit"
        ],
        "nodes": [
          {
            "label": "مشكلة تنفيذ في المال",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.2
        },
        "follow": [
          "q37"
        ]
      }
    ]
  },
  {
    "id": "q08",
    "domain": "work",
    "domains": [
      "work",
      "money"
    ],
    "text": "لماذا تبقى في عملك الحالي فعلاً؟",
    "voi": 0.9,
    "burden": 0.35,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "أحتاج الراتب وليس عندي بديل جاهز",
        "weights": {
          "work": 0.9,
          "money": 0.85
        },
        "tags": [
          "constraint",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "لا بديل في العمل",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-work-stagnation",
          "delta": 0.22
        },
        "follow": [
          "q12"
        ]
      },
      {
        "id": "b",
        "label": "أتعلّم وأتقدّم فيه فعلاً",
        "weights": {
          "work": 0.85,
          "learning": 0.7
        },
        "tags": [
          "skill",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "عمل يقدّمني",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-work-growth",
          "delta": 0.2
        },
        "follow": [
          "q13"
        ]
      },
      {
        "id": "c",
        "label": "الاستقرار والقرب من السكن",
        "weights": {
          "work": 0.8,
          "environment": 0.6
        },
        "tags": [
          "value-family",
          "constraint"
        ],
        "nodes": [
          {
            "label": "استقرار وقرب",
            "type": "value"
          }
        ],
        "hyp": {
          "id": "h-stability-value",
          "delta": 0.18
        },
        "follow": [
          "q49"
        ]
      },
      {
        "id": "d",
        "label": "العادة والخوف من التغيير أكثر من أي سبب",
        "weights": {
          "work": 0.85,
          "thinking": 0.7
        },
        "tags": [
          "habit",
          "risk"
        ],
        "nodes": [
          {
            "label": "خوف من تغيير العمل",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-risk-aversion",
          "delta": 0.22
        },
        "follow": [
          "q39"
        ]
      }
    ]
  },
  {
    "id": "q09",
    "domain": "work",
    "domains": [
      "work",
      "opportunities"
    ],
    "text": "ما الذي تتقنه في عملك ولا يأخذ قيمته كاملة؟",
    "voi": 0.91,
    "burden": 0.3,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "سرعة وجودة يعتمد عليها الآخرون",
        "weights": {
          "work": 0.9,
          "opportunities": 0.6
        },
        "tags": [
          "skill",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "جودة في العمل",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.22
        },
        "follow": [
          "q06"
        ]
      },
      {
        "id": "b",
        "label": "التعامل مع الزبائن وكسب ثقتهم",
        "weights": {
          "work": 0.85,
          "relationships": 0.7
        },
        "tags": [
          "skill",
          "person"
        ],
        "nodes": [
          {
            "label": "ثقة الزبائن",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.2
        },
        "follow": [
          "q29"
        ]
      },
      {
        "id": "c",
        "label": "حل المشاكل وتنظيم العمل تحت الضغط",
        "weights": {
          "work": 0.9,
          "thinking": 0.6
        },
        "tags": [
          "skill",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "حل المشاكل تحت الضغط",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.2
        },
        "follow": [
          "q43"
        ]
      },
      {
        "id": "d",
        "label": "لا أعرف نقطة قوتي في العمل بالضبط",
        "weights": {
          "work": 0.75,
          "learning": 0.6
        },
        "tags": [
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "نقطة قوة لا أعرفها",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.18
        },
        "follow": [
          "q14"
        ]
      }
    ]
  },
  {
    "id": "q10",
    "domain": "work",
    "domains": [
      "work",
      "learning"
    ],
    "text": "ما أكبر عائق أمام تقدّمك في عملك الآن؟",
    "voi": 0.92,
    "burden": 0.35,
    "goalRel": 0.92,
    "options": [
      {
        "id": "a",
        "label": "تنقصني مهارة أو شهادة مطلوبة",
        "weights": {
          "work": 0.9,
          "learning": 0.9
        },
        "tags": [
          "knowledge-gap",
          "constraint"
        ],
        "nodes": [
          {
            "label": "مهارة ناقصة",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.25
        },
        "follow": [
          "q19"
        ]
      },
      {
        "id": "b",
        "label": "لا توجد فرص أفضل حولي الآن",
        "weights": {
          "work": 0.85,
          "environment": 0.8,
          "opportunities": 0.6
        },
        "tags": [
          "place",
          "constraint"
        ],
        "nodes": [
          {
            "label": "فرص قليلة حولي",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.2
        },
        "follow": [
          "q51"
        ]
      },
      {
        "id": "c",
        "label": "علاقاتي ضعيفة ولا أعرف من يفتح الأبواب",
        "weights": {
          "work": 0.85,
          "relationships": 0.8
        },
        "tags": [
          "person",
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "علاقات عمل ضعيفة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-network-gap",
          "delta": 0.22
        },
        "follow": [
          "q56"
        ]
      },
      {
        "id": "d",
        "label": "وقتي وطاقتي لا يسمحان بخطوة أخرى",
        "weights": {
          "work": 0.8,
          "time": 0.8,
          "health": 0.6
        },
        "tags": [
          "time-block",
          "energy",
          "constraint"
        ],
        "nodes": [
          {
            "label": "وقت وطاقة قليلان",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.22
        },
        "follow": [
          "q32"
        ]
      }
    ]
  },
  {
    "id": "q11",
    "domain": "work",
    "domains": [
      "work",
      "relationships"
    ],
    "text": "كيف يؤثر عملك ومديرك وزملاؤك فيك؟",
    "voi": 0.84,
    "burden": 0.4,
    "goalRel": 0.75,
    "options": [
      {
        "id": "a",
        "label": "يدعمونني وأتعلم منهم",
        "weights": {
          "work": 0.8,
          "relationships": 0.7
        },
        "tags": [
          "support",
          "person"
        ],
        "nodes": [
          {
            "label": "دعم في العمل",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.2
        },
        "follow": [
          "q26"
        ]
      },
      {
        "id": "b",
        "label": "لا دعم ولا ضرر كبير",
        "weights": {
          "work": 0.7,
          "environment": 0.5
        },
        "tags": [
          "constraint"
        ],
        "nodes": [
          {
            "label": "بيئة عمل عادية",
            "type": "place"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.08
        },
        "follow": [
          "q50"
        ]
      },
      {
        "id": "c",
        "label": "يستنزفون طاقتي ويقلّلون رغبتي في التطوّر",
        "weights": {
          "work": 0.9,
          "health": 0.7
        },
        "tags": [
          "conflict",
          "energy",
          "problem"
        ],
        "nodes": [
          {
            "label": "بيئة عمل مستنزفة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.24
        },
        "follow": [
          "q24"
        ]
      },
      {
        "id": "d",
        "label": "الضغط عالٍ، لكنه يعلّمني بسرعة",
        "weights": {
          "work": 0.85,
          "learning": 0.6,
          "health": 0.5
        },
        "tags": [
          "energy",
          "skill",
          "risk"
        ],
        "nodes": [
          {
            "label": "ضغط يعلّمني",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-work-growth",
          "delta": 0.15
        },
        "follow": [
          "q20"
        ]
      }
    ]
  },
  {
    "id": "q12",
    "domain": "work",
    "domains": [
      "work",
      "money",
      "time"
    ],
    "text": "ما العمل الإضافي الذي يناسب وقتك فعلاً؟",
    "voi": 0.9,
    "burden": 0.35,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "ساعات إضافية في مهنتي أيام الراحة",
        "weights": {
          "work": 0.9,
          "money": 0.8,
          "time": 0.6
        },
        "tags": [
          "skill",
          "time-block",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "عمل إضافي بنفس المهارة",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.22
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "b",
        "label": "خدمة صغيرة أقدّمها لحسابي",
        "weights": {
          "work": 0.85,
          "money": 0.85,
          "opportunities": 0.8
        },
        "tags": [
          "skill",
          "opportunity",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "خدمة مستقلة صغيرة",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.24
        },
        "follow": [
          "q06",
          "q59"
        ]
      },
      {
        "id": "c",
        "label": "عمل موسمي أو متقطّع عند توفّره",
        "weights": {
          "work": 0.75,
          "money": 0.7,
          "time": 0.6
        },
        "tags": [
          "opportunity",
          "time-block"
        ],
        "nodes": [
          {
            "label": "عمل متقطّع",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-opportunity-ready",
          "delta": 0.18
        },
        "follow": [
          "q55"
        ]
      },
      {
        "id": "d",
        "label": "لا أستطيع إضافة عمل الآن دون ضرر لصحتي أو عملي",
        "weights": {
          "work": 0.8,
          "health": 0.85,
          "time": 0.7
        },
        "tags": [
          "constraint",
          "energy",
          "value-health"
        ],
        "nodes": [
          {
            "label": "حدّ طاقتي الحالي",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.24
        },
        "follow": [
          "q20"
        ]
      }
    ]
  },
  {
    "id": "q13",
    "domain": "work",
    "domains": [
      "work",
      "goals"
    ],
    "text": "بعد سنة، ما التقدّم الذي تريده في عملك؟",
    "voi": 0.93,
    "burden": 0.3,
    "goalRel": 0.95,
    "options": [
      {
        "id": "a",
        "label": "نفس المجال براتب وشروط أفضل",
        "weights": {
          "work": 0.95,
          "money": 0.8,
          "goals": 0.8
        },
        "tags": [
          "goal",
          "value-money"
        ],
        "nodes": [
          {
            "label": "راتب وشروط أفضل",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.22
        },
        "follow": [
          "q44"
        ]
      },
      {
        "id": "b",
        "label": "مسؤولية أكبر في مكاني",
        "weights": {
          "work": 0.9,
          "goals": 0.8
        },
        "tags": [
          "goal",
          "skill"
        ],
        "nodes": [
          {
            "label": "مسؤولية أكبر",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.2
        },
        "follow": [
          "q09"
        ]
      },
      {
        "id": "c",
        "label": "دخل جانبي ثابت بجانب عملي",
        "weights": {
          "work": 0.85,
          "money": 0.9,
          "opportunities": 0.7
        },
        "tags": [
          "goal",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "دخل جانبي ثابت",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.2
        },
        "follow": [
          "q12"
        ]
      },
      {
        "id": "d",
        "label": "تغيير المجال بعد بناء مهارة جديدة",
        "weights": {
          "work": 0.9,
          "learning": 0.9,
          "goals": 0.85
        },
        "tags": [
          "goal",
          "knowledge-gap",
          "risk"
        ],
        "nodes": [
          {
            "label": "تغيير المجال",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.22
        },
        "follow": [
          "q14"
        ]
      }
    ]
  },
  {
    "id": "q14",
    "domain": "learning",
    "domains": [
      "learning",
      "work",
      "money"
    ],
    "text": "ما المهارة التي لو أتقنتها ستغيّر وضعك أكثر؟",
    "voi": 0.94,
    "burden": 0.3,
    "goalRel": 0.95,
    "options": [
      {
        "id": "a",
        "label": "مهارة ترفع قيمتي في سوق العمل",
        "weights": {
          "learning": 0.95,
          "work": 0.9,
          "money": 0.8
        },
        "tags": [
          "skill",
          "goal",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "مهارة مطلوبة",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.25
        },
        "follow": [
          "q19"
        ]
      },
      {
        "id": "b",
        "label": "لغة تفتح فرصاً أو زبائن جدداً",
        "weights": {
          "learning": 0.9,
          "opportunities": 0.8
        },
        "tags": [
          "knowledge-gap",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "لغة جديدة",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.22
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "c",
        "label": "مهارة رقمية أعمل بها من الهاتف أو الحاسوب",
        "weights": {
          "learning": 0.9,
          "money": 0.7,
          "environment": 0.5
        },
        "tags": [
          "skill",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "مهارة رقمية",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.22
        },
        "follow": [
          "q50"
        ]
      },
      {
        "id": "d",
        "label": "لا أعرف أي مهارة تستحق وقتي",
        "weights": {
          "learning": 0.8,
          "thinking": 0.7
        },
        "tags": [
          "knowledge-gap",
          "problem"
        ],
        "nodes": [
          {
            "label": "مهارة لم أخترها بعد",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.2
        },
        "follow": [
          "q41"
        ]
      }
    ]
  },
  {
    "id": "q15",
    "domain": "learning",
    "domains": [
      "learning",
      "time"
    ],
    "text": "ما طريقة التعلم التي تنجح معك فعلاً؟",
    "voi": 0.82,
    "burden": 0.3,
    "goalRel": 0.75,
    "options": [
      {
        "id": "a",
        "label": "التطبيق أثناء العمل مباشرة",
        "weights": {
          "learning": 0.9,
          "work": 0.6
        },
        "tags": [
          "skill",
          "habit",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "تعلم بالتطبيق",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.2
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "b",
        "label": "دروس قصيرة بالفيديو على الهاتف",
        "weights": {
          "learning": 0.85,
          "time": 0.6
        },
        "tags": [
          "time-block",
          "habit"
        ],
        "nodes": [
          {
            "label": "دروس قصيرة",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.15
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "c",
        "label": "شخص يعلّمني ويتابعني خطوة بخطوة",
        "weights": {
          "learning": 0.85,
          "relationships": 0.7
        },
        "tags": [
          "person",
          "support"
        ],
        "nodes": [
          {
            "label": "مرشد أو معلّم",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.2
        },
        "follow": [
          "q56"
        ]
      },
      {
        "id": "d",
        "label": "القراءة والدراسة وحدي",
        "weights": {
          "learning": 0.85,
          "thinking": 0.6
        },
        "tags": [
          "knowledge-gap",
          "habit"
        ],
        "nodes": [
          {
            "label": "دراسة وحدي",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.15
        },
        "follow": [
          "q52"
        ]
      }
    ]
  },
  {
    "id": "q16",
    "domain": "learning",
    "domains": [
      "learning",
      "time",
      "health"
    ],
    "text": "ما الذي يوقف تعلّمك عادة بعد أن تبدأ؟",
    "voi": 0.88,
    "burden": 0.35,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "التعب بعد العمل",
        "weights": {
          "learning": 0.85,
          "health": 0.85,
          "time": 0.6
        },
        "tags": [
          "energy",
          "constraint"
        ],
        "nodes": [
          {
            "label": "تعب يوقف التعلم",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.24
        },
        "follow": [
          "q20"
        ]
      },
      {
        "id": "b",
        "label": "لا أرى نتيجة سريعة فأفقد الحماس",
        "weights": {
          "learning": 0.85,
          "thinking": 0.7
        },
        "tags": [
          "behaviour-gap",
          "goal"
        ],
        "nodes": [
          {
            "label": "لا نتيجة سريعة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.2
        },
        "follow": [
          "q45"
        ]
      },
      {
        "id": "c",
        "label": "لا خطة واضحة، وأتنقّل بين مواضيع كثيرة",
        "weights": {
          "learning": 0.9,
          "thinking": 0.7
        },
        "tags": [
          "knowledge-gap",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "تشتّت التعلم",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.22
        },
        "follow": [
          "q14"
        ]
      },
      {
        "id": "d",
        "label": "ضغط المال يجعل التعلم يبدو رفاهية",
        "weights": {
          "learning": 0.8,
          "money": 0.85
        },
        "tags": [
          "money-pressure",
          "value-money"
        ],
        "nodes": [
          {
            "label": "ضغط مال ضد التعلم",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-money-pressure",
          "delta": 0.2
        },
        "follow": [
          "q07"
        ]
      }
    ]
  },
  {
    "id": "q17",
    "domain": "learning",
    "domains": [
      "learning",
      "thinking"
    ],
    "text": "ما المعرفة الناقصة التي تعطّل قراراً مهماً أمامك؟",
    "voi": 0.87,
    "burden": 0.4,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "معرفة السوق والرواتب والفرص الحقيقية",
        "weights": {
          "learning": 0.85,
          "work": 0.8,
          "opportunities": 0.7
        },
        "tags": [
          "knowledge-gap",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "معرفة السوق",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.22
        },
        "follow": [
          "q59"
        ]
      },
      {
        "id": "b",
        "label": "معرفة كيف أبدأ خطوة بخطوة",
        "weights": {
          "learning": 0.9,
          "goals": 0.7
        },
        "tags": [
          "knowledge-gap",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "خطوات البدء",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.22
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "c",
        "label": "معرفة حقوقي وشروط العمل",
        "weights": {
          "learning": 0.8,
          "work": 0.8
        },
        "tags": [
          "knowledge-gap",
          "risk"
        ],
        "nodes": [
          {
            "label": "حقوق وشروط العمل",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.18
        },
        "follow": [
          "q08"
        ]
      },
      {
        "id": "d",
        "label": "لا نقص معرفة، النقص في الحسم والتنفيذ",
        "weights": {
          "learning": 0.7,
          "thinking": 0.9
        },
        "tags": [
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "نقص الحسم والتنفيذ",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.22
        },
        "follow": [
          "q38"
        ]
      }
    ]
  },
  {
    "id": "q18",
    "domain": "learning",
    "domains": [
      "learning",
      "time"
    ],
    "text": "ما وقت التعلم اليومي الذي تستطيع حمايته؟",
    "voi": 0.84,
    "burden": 0.25,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "15 دقيقة ثابتة كل يوم",
        "weights": {
          "learning": 0.85,
          "time": 0.8
        },
        "tags": [
          "time-block",
          "habit",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "ربع ساعة تعلم يومية",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.2
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "b",
        "label": "ساعة في أيام الراحة فقط",
        "weights": {
          "learning": 0.8,
          "time": 0.75
        },
        "tags": [
          "time-block",
          "habit"
        ],
        "nodes": [
          {
            "label": "ساعة تعلم أسبوعية",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.15
        },
        "follow": [
          "q36"
        ]
      },
      {
        "id": "c",
        "label": "وقت التنقّل أو الانتظار",
        "weights": {
          "learning": 0.8,
          "time": 0.85,
          "environment": 0.5
        },
        "tags": [
          "resource-unused",
          "time-block"
        ],
        "nodes": [
          {
            "label": "وقت تنقّل لا أستعمله",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.2
        },
        "follow": [
          "q32"
        ]
      },
      {
        "id": "d",
        "label": "لا وقت حالياً إلا إذا حذفت شيئاً آخر",
        "weights": {
          "learning": 0.75,
          "time": 0.9
        },
        "tags": [
          "constraint",
          "time-block"
        ],
        "nodes": [
          {
            "label": "وقت مزدحم",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.2
        },
        "follow": [
          "q35"
        ]
      }
    ]
  },
  {
    "id": "q19",
    "domain": "learning",
    "domains": [
      "learning",
      "money",
      "work"
    ],
    "text": "أين أولويتك: اللغة أم التقنية أم الشهادة؟",
    "voi": 0.86,
    "burden": 0.35,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "لغة، لأنها شرط لفرص أفضل",
        "weights": {
          "learning": 0.9,
          "work": 0.8
        },
        "tags": [
          "knowledge-gap",
          "goal"
        ],
        "nodes": [
          {
            "label": "لغة للعمل",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.2
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "b",
        "label": "مهارة تقنية تدرّ دخلاً مباشراً",
        "weights": {
          "learning": 0.9,
          "money": 0.85
        },
        "tags": [
          "skill",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "مهارة تقنية مربحة",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.22
        },
        "follow": [
          "q06"
        ]
      },
      {
        "id": "c",
        "label": "شهادة رسمية تفتح أبواباً مغلقة",
        "weights": {
          "learning": 0.85,
          "work": 0.8,
          "goals": 0.7
        },
        "tags": [
          "goal",
          "constraint"
        ],
        "nodes": [
          {
            "label": "شهادة رسمية",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.18
        },
        "follow": [
          "q13"
        ]
      },
      {
        "id": "d",
        "label": "خبرة عملية أهم من الثلاثة الآن",
        "weights": {
          "learning": 0.8,
          "work": 0.85
        },
        "tags": [
          "skill",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "خبرة عملية",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.18
        },
        "follow": [
          "q09"
        ]
      }
    ]
  },
  {
    "id": "q20",
    "domain": "health",
    "domains": [
      "health",
      "time",
      "work"
    ],
    "text": "كيف يؤثر نومك في طاقتك وقراراتك؟",
    "voi": 0.9,
    "burden": 0.3,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "أنام قليلاً وأبدأ اليوم مرهقاً",
        "weights": {
          "health": 0.95,
          "time": 0.7,
          "work": 0.6
        },
        "tags": [
          "energy",
          "habit",
          "problem"
        ],
        "nodes": [
          {
            "label": "نوم لا يكفي",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.25
        },
        "follow": [
          "q33"
        ]
      },
      {
        "id": "b",
        "label": "نومي متقطّع أو مواعيده غير ثابتة",
        "weights": {
          "health": 0.9,
          "time": 0.7
        },
        "tags": [
          "habit",
          "energy"
        ],
        "nodes": [
          {
            "label": "مواعيد نوم غير ثابتة",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.2
        },
        "follow": [
          "q32"
        ]
      },
      {
        "id": "c",
        "label": "أنام جيداً غالباً وطاقتي مقبولة",
        "weights": {
          "health": 0.75,
          "opportunities": 0.5
        },
        "tags": [
          "resource-unused",
          "energy"
        ],
        "nodes": [
          {
            "label": "طاقة مستقرة",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-energy-available",
          "delta": 0.18
        },
        "follow": [
          "q21"
        ]
      },
      {
        "id": "d",
        "label": "السهر على الهاتف هو السبب الأساسي",
        "weights": {
          "health": 0.9,
          "time": 0.8
        },
        "tags": [
          "habit",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "سهر على الهاتف",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.24
        },
        "follow": [
          "q34"
        ]
      }
    ]
  },
  {
    "id": "q21",
    "domain": "health",
    "domains": [
      "health",
      "time"
    ],
    "text": "ما وضع الحركة والرياضة في أسبوعك؟",
    "voi": 0.82,
    "burden": 0.3,
    "goalRel": 0.7,
    "options": [
      {
        "id": "a",
        "label": "لا حركة مقصودة تقريباً",
        "weights": {
          "health": 0.9,
          "time": 0.5
        },
        "tags": [
          "behaviour-gap",
          "habit"
        ],
        "nodes": [
          {
            "label": "لا حركة",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.2
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "b",
        "label": "عملي بدني ويكفيني",
        "weights": {
          "health": 0.75,
          "work": 0.7
        },
        "tags": [
          "energy",
          "constraint"
        ],
        "nodes": [
          {
            "label": "جهد بدني في العمل",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.15
        },
        "follow": [
          "q23"
        ]
      },
      {
        "id": "c",
        "label": "أتحرك أحياناً دون انتظام",
        "weights": {
          "health": 0.8,
          "time": 0.5
        },
        "tags": [
          "habit",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "حركة غير منتظمة",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.15
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "d",
        "label": "منتظم في رياضة أو مشي وأشعر بأثره",
        "weights": {
          "health": 0.85,
          "goals": 0.5
        },
        "tags": [
          "habit",
          "value-health",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "رياضة منتظمة",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-energy-available",
          "delta": 0.2
        },
        "follow": [
          "q44"
        ]
      }
    ]
  },
  {
    "id": "q22",
    "domain": "health",
    "domains": [
      "health",
      "money"
    ],
    "text": "ما العادة الصحية التي تؤثر في مالك وطاقتك أكثر؟",
    "voi": 0.88,
    "burden": 0.45,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "التدخين أو مشروبات منبّهة كثيرة",
        "weights": {
          "health": 0.9,
          "money": 0.75
        },
        "tags": [
          "habit",
          "money-pressure",
          "energy"
        ],
        "nodes": [
          {
            "label": "عادة مكلفة",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.24
        },
        "follow": [
          "q03"
        ]
      },
      {
        "id": "b",
        "label": "أكل غير منتظم أو وجبات سريعة كثيرة",
        "weights": {
          "health": 0.85,
          "money": 0.6
        },
        "tags": [
          "habit",
          "energy"
        ],
        "nodes": [
          {
            "label": "أكل غير منتظم",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.18
        },
        "follow": [
          "q35"
        ]
      },
      {
        "id": "c",
        "label": "تأجيل الأكل والراحة حتى الإنهاك",
        "weights": {
          "health": 0.9,
          "work": 0.6
        },
        "tags": [
          "energy",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "إنهاك متكرر",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.22
        },
        "follow": [
          "q11"
        ]
      },
      {
        "id": "d",
        "label": "لا عادة ضارة كبيرة، المشكلة في النوم أو الضغط",
        "weights": {
          "health": 0.75,
          "thinking": 0.6
        },
        "tags": [
          "energy",
          "problem"
        ],
        "nodes": [
          {
            "label": "ضغط أو نوم مضطرب",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.15
        },
        "follow": [
          "q24"
        ]
      }
    ]
  },
  {
    "id": "q23",
    "domain": "health",
    "domains": [
      "health",
      "work"
    ],
    "text": "هل عندك تعب أو ألم متكرر يحدّ من عملك؟",
    "voi": 0.86,
    "burden": 0.45,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "ألم ظهر أو قدمين أو مفاصل من العمل",
        "weights": {
          "health": 0.9,
          "work": 0.75
        },
        "tags": [
          "problem",
          "constraint",
          "value-health"
        ],
        "nodes": [
          {
            "label": "ألم من العمل",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-health-limit",
          "delta": 0.24
        },
        "follow": [
          "q25"
        ]
      },
      {
        "id": "b",
        "label": "صداع أو إجهاد عينين متكرر",
        "weights": {
          "health": 0.85,
          "time": 0.5
        },
        "tags": [
          "problem",
          "energy"
        ],
        "nodes": [
          {
            "label": "صداع وإجهاد",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-health-limit",
          "delta": 0.18
        },
        "follow": [
          "q20"
        ]
      },
      {
        "id": "c",
        "label": "تعب عام دون سبب واضح",
        "weights": {
          "health": 0.9,
          "thinking": 0.6
        },
        "tags": [
          "energy",
          "problem",
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "تعب عام",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-health-limit",
          "delta": 0.22
        },
        "follow": [
          "q25"
        ]
      },
      {
        "id": "d",
        "label": "لا شيء متكرر يحدّني الآن",
        "weights": {
          "health": 0.7,
          "opportunities": 0.5
        },
        "tags": [
          "resource-unused",
          "value-health"
        ],
        "nodes": [
          {
            "label": "صحة لا تحدّ خططي",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-energy-available",
          "delta": 0.15
        },
        "follow": [
          "q12"
        ]
      }
    ]
  },
  {
    "id": "q24",
    "domain": "health",
    "domains": [
      "health",
      "thinking",
      "money"
    ],
    "text": "عندما يرتفع الضغط عليك، ما أول قرار يتأثر؟",
    "voi": 0.89,
    "burden": 0.45,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "أصرف أكثر أو أطلب ما يريحني فوراً",
        "weights": {
          "health": 0.8,
          "money": 0.85,
          "thinking": 0.7
        },
        "tags": [
          "habit",
          "money-pressure",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "صرف عند الضغط",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-stress-decision",
          "delta": 0.24
        },
        "follow": [
          "q03"
        ]
      },
      {
        "id": "b",
        "label": "أؤجّل القرارات المهمة وأتجنّبها",
        "weights": {
          "health": 0.8,
          "thinking": 0.9,
          "goals": 0.6
        },
        "tags": [
          "behaviour-gap",
          "problem"
        ],
        "nodes": [
          {
            "label": "تجنّب عند الضغط",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.24
        },
        "follow": [
          "q38"
        ]
      },
      {
        "id": "c",
        "label": "يتوتر تعاملي مع الناس القريبين",
        "weights": {
          "health": 0.8,
          "relationships": 0.85
        },
        "tags": [
          "conflict",
          "energy"
        ],
        "nodes": [
          {
            "label": "توتر مع القريبين",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-relationship-strain",
          "delta": 0.2
        },
        "follow": [
          "q30"
        ]
      },
      {
        "id": "d",
        "label": "أعمل أكثر وأهمل النوم والراحة",
        "weights": {
          "health": 0.9,
          "work": 0.7,
          "time": 0.6
        },
        "tags": [
          "energy",
          "habit"
        ],
        "nodes": [
          {
            "label": "عمل زائد عند الضغط",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.22
        },
        "follow": [
          "q20"
        ]
      }
    ]
  },
  {
    "id": "q25",
    "domain": "health",
    "domains": [
      "health",
      "money"
    ],
    "text": "ما الفحص أو المتابعة الصحية التي تؤجّلها؟",
    "voi": 0.8,
    "burden": 0.45,
    "goalRel": 0.7,
    "options": [
      {
        "id": "a",
        "label": "فحص عام أو تحاليل بسبب الكلفة",
        "weights": {
          "health": 0.85,
          "money": 0.8
        },
        "tags": [
          "money-pressure",
          "constraint",
          "value-health"
        ],
        "nodes": [
          {
            "label": "فحص مؤجل للكلفة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-health-limit",
          "delta": 0.2
        },
        "follow": [
          "q04"
        ]
      },
      {
        "id": "b",
        "label": "أسنان أو نظر أو ألم أعرف مكانه",
        "weights": {
          "health": 0.9,
          "money": 0.6
        },
        "tags": [
          "problem",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "علاج مؤجل معروف",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-health-limit",
          "delta": 0.22
        },
        "follow": [
          "q23"
        ]
      },
      {
        "id": "c",
        "label": "لا أعرف من أين أبدأ",
        "weights": {
          "health": 0.8,
          "learning": 0.6
        },
        "tags": [
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "لا أعرف من أين أبدأ",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.18
        },
        "follow": [
          "q17"
        ]
      },
      {
        "id": "d",
        "label": "لا شيء مؤجلاً يستحق الذكر",
        "weights": {
          "health": 0.65,
          "goals": 0.5
        },
        "tags": [
          "value-health",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "متابعة صحية مستقرة",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-energy-available",
          "delta": 0.12
        },
        "follow": [
          "q21"
        ]
      }
    ]
  },
  {
    "id": "q26",
    "domain": "relationships",
    "domains": [
      "relationships",
      "opportunities"
    ],
    "text": "من يدعمك فعلاً عندما تحتاج شيئاً؟",
    "voi": 0.88,
    "burden": 0.35,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "شخص من العائلة أعتمد عليه",
        "weights": {
          "relationships": 0.9,
          "environment": 0.5
        },
        "tags": [
          "person",
          "support",
          "value-family"
        ],
        "nodes": [
          {
            "label": "دعم عائلي",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.22
        },
        "follow": [
          "q28"
        ]
      },
      {
        "id": "b",
        "label": "صديق أو زميل يساعدني عملياً",
        "weights": {
          "relationships": 0.9,
          "opportunities": 0.6
        },
        "tags": [
          "person",
          "support"
        ],
        "nodes": [
          {
            "label": "صديق داعم",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.22
        },
        "follow": [
          "q29"
        ]
      },
      {
        "id": "c",
        "label": "شريكتي أو شخص قريب مني",
        "weights": {
          "relationships": 0.9,
          "health": 0.5
        },
        "tags": [
          "person",
          "support",
          "value-family"
        ],
        "nodes": [
          {
            "label": "دعم قريب",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.2
        },
        "follow": [
          "q30"
        ]
      },
      {
        "id": "d",
        "label": "لا أحد واضح، أعتمد على نفسي",
        "weights": {
          "relationships": 0.85,
          "thinking": 0.6
        },
        "tags": [
          "constraint",
          "problem"
        ],
        "nodes": [
          {
            "label": "لا شبكة دعم",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-network-gap",
          "delta": 0.24
        },
        "follow": [
          "q31"
        ]
      }
    ]
  },
  {
    "id": "q27",
    "domain": "relationships",
    "domains": [
      "relationships",
      "health"
    ],
    "text": "ما العلاقة التي تستهلكك أكثر مما تعطيك؟",
    "voi": 0.87,
    "burden": 0.5,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "علاقة عائلية مليئة بالالتزامات",
        "weights": {
          "relationships": 0.9,
          "money": 0.6,
          "health": 0.6
        },
        "tags": [
          "conflict",
          "value-family",
          "constraint"
        ],
        "nodes": [
          {
            "label": "التزامات عائلية مستنزفة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-relationship-strain",
          "delta": 0.22
        },
        "follow": [
          "q28"
        ]
      },
      {
        "id": "b",
        "label": "صداقة أقدّم فيها أكثر مما آخذ",
        "weights": {
          "relationships": 0.85,
          "time": 0.6
        },
        "tags": [
          "conflict",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "صداقة غير متوازنة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-relationship-strain",
          "delta": 0.2
        },
        "follow": [
          "q31"
        ]
      },
      {
        "id": "c",
        "label": "علاقة عمل متوترة لا أستطيع تجنّبها",
        "weights": {
          "relationships": 0.85,
          "work": 0.8
        },
        "tags": [
          "conflict",
          "constraint",
          "person"
        ],
        "nodes": [
          {
            "label": "توتر في العمل",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.22
        },
        "follow": [
          "q11"
        ]
      },
      {
        "id": "d",
        "label": "لا علاقة مستنزفة واضحة الآن",
        "weights": {
          "relationships": 0.65,
          "health": 0.5
        },
        "tags": [
          "support",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "علاقات متوازنة",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.15
        },
        "follow": [
          "q26"
        ]
      }
    ]
  },
  {
    "id": "q28",
    "domain": "relationships",
    "domains": [
      "relationships",
      "money"
    ],
    "text": "كيف تؤثر مسؤوليات العائلة في خططك ومالك؟",
    "voi": 0.9,
    "burden": 0.45,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "أتحمّل جزءاً ثابتاً من مصاريف البيت",
        "weights": {
          "relationships": 0.9,
          "money": 0.9
        },
        "tags": [
          "value-family",
          "constraint",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "مساهمة ثابتة في البيت",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-family-obligation",
          "delta": 0.24
        },
        "follow": [
          "q02"
        ]
      },
      {
        "id": "b",
        "label": "المساعدة متقطّعة وغير متوقعة",
        "weights": {
          "relationships": 0.85,
          "money": 0.8
        },
        "tags": [
          "value-family",
          "risk"
        ],
        "nodes": [
          {
            "label": "مساعدات عائلية مفاجئة",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-family-obligation",
          "delta": 0.2
        },
        "follow": [
          "q05"
        ]
      },
      {
        "id": "c",
        "label": "العائلة تدعمني أكثر مما أتحمّل عنها",
        "weights": {
          "relationships": 0.85,
          "environment": 0.6
        },
        "tags": [
          "support",
          "value-family",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "دعم عائلي",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.22
        },
        "follow": [
          "q49"
        ]
      },
      {
        "id": "d",
        "label": "توقعات العائلة تقيّد اختياراتي",
        "weights": {
          "relationships": 0.9,
          "goals": 0.8,
          "thinking": 0.6
        },
        "tags": [
          "conflict",
          "value-family",
          "constraint"
        ],
        "nodes": [
          {
            "label": "توقعات عائلية تقيّدني",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.24
        },
        "follow": [
          "q45"
        ]
      }
    ]
  },
  {
    "id": "q29",
    "domain": "relationships",
    "domains": [
      "relationships",
      "opportunities",
      "work"
    ],
    "text": "ماذا يمكن أن تفتح لك معارفك الحالية؟",
    "voi": 0.89,
    "burden": 0.3,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "فرص عمل أو زبائن لو طلبت بوضوح",
        "weights": {
          "relationships": 0.9,
          "opportunities": 0.9,
          "work": 0.7
        },
        "tags": [
          "person",
          "opportunity",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "معارف تفتح فرصاً",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.24
        },
        "follow": [
          "q56"
        ]
      },
      {
        "id": "b",
        "label": "معلومات ونصائح ممن سبقوني",
        "weights": {
          "relationships": 0.85,
          "learning": 0.7
        },
        "tags": [
          "person",
          "knowledge-gap",
          "support"
        ],
        "nodes": [
          {
            "label": "خبرة معارف",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.2
        },
        "follow": [
          "q17"
        ]
      },
      {
        "id": "c",
        "label": "معارفي ضيقة وتشبه وضعي الحالي",
        "weights": {
          "relationships": 0.85,
          "environment": 0.7
        },
        "tags": [
          "constraint",
          "person"
        ],
        "nodes": [
          {
            "label": "معارف ضيقة",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-network-gap",
          "delta": 0.24
        },
        "follow": [
          "q53"
        ]
      },
      {
        "id": "d",
        "label": "عندي معارف لكن لا أتواصل معهم",
        "weights": {
          "relationships": 0.8,
          "opportunities": 0.7
        },
        "tags": [
          "behaviour-gap",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "علاقات نائمة",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.2
        },
        "follow": [
          "q31"
        ]
      }
    ]
  },
  {
    "id": "q30",
    "domain": "relationships",
    "domains": [
      "relationships",
      "thinking"
    ],
    "text": "ما الخلاف المتكرر مع شخص قريب؟ وما سببه؟",
    "voi": 0.84,
    "burden": 0.55,
    "goalRel": 0.75,
    "options": [
      {
        "id": "a",
        "label": "المال والمصاريف ومن يتحمّل ماذا",
        "weights": {
          "relationships": 0.9,
          "money": 0.85
        },
        "tags": [
          "conflict",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "خلاف حول المال",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-relationship-strain",
          "delta": 0.22
        },
        "follow": [
          "q28"
        ]
      },
      {
        "id": "b",
        "label": "الوقت والاهتمام والأولويات",
        "weights": {
          "relationships": 0.9,
          "time": 0.7,
          "goals": 0.6
        },
        "tags": [
          "conflict",
          "value-family"
        ],
        "nodes": [
          {
            "label": "خلاف حول الوقت",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.2
        },
        "follow": [
          "q45"
        ]
      },
      {
        "id": "c",
        "label": "قرارات مستقبلية لا نتفق عليها",
        "weights": {
          "relationships": 0.85,
          "goals": 0.85
        },
        "tags": [
          "conflict",
          "goal"
        ],
        "nodes": [
          {
            "label": "اختلاف حول المستقبل",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.22
        },
        "follow": [
          "q44"
        ]
      },
      {
        "id": "d",
        "label": "لا خلاف متكرراً مهماً الآن",
        "weights": {
          "relationships": 0.6,
          "health": 0.5
        },
        "tags": [
          "support"
        ],
        "nodes": [
          {
            "label": "علاقات قريبة مستقرة",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.12
        },
        "follow": [
          "q26"
        ]
      }
    ]
  },
  {
    "id": "q31",
    "domain": "relationships",
    "domains": [
      "relationships",
      "thinking"
    ],
    "text": "لماذا يصعب عليك طلب المساعدة أو الفرصة؟",
    "voi": 0.86,
    "burden": 0.45,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "أخاف الرفض أو الإحراج",
        "weights": {
          "relationships": 0.85,
          "thinking": 0.8
        },
        "tags": [
          "behaviour-gap",
          "risk"
        ],
        "nodes": [
          {
            "label": "خوف من الرفض",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.22
        },
        "follow": [
          "q39"
        ]
      },
      {
        "id": "b",
        "label": "لا أريد أن أكون مديناً لأحد",
        "weights": {
          "relationships": 0.8,
          "money": 0.6,
          "thinking": 0.6
        },
        "tags": [
          "value-freedom",
          "constraint"
        ],
        "nodes": [
          {
            "label": "لا أريد ديناً لأحد",
            "type": "value"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.18
        },
        "follow": [
          "q45"
        ]
      },
      {
        "id": "c",
        "label": "لا أعرف ماذا أطلب ولا ممن",
        "weights": {
          "relationships": 0.85,
          "opportunities": 0.7
        },
        "tags": [
          "knowledge-gap",
          "person"
        ],
        "nodes": [
          {
            "label": "طلب غير واضح",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.2
        },
        "follow": [
          "q56"
        ]
      },
      {
        "id": "d",
        "label": "أطلب عادة ولا أجد صعوبة كبيرة",
        "weights": {
          "relationships": 0.75,
          "opportunities": 0.7
        },
        "tags": [
          "support",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "أستطيع طلب الفرص",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-opportunity-ready",
          "delta": 0.18
        },
        "follow": [
          "q55"
        ]
      }
    ]
  },
  {
    "id": "q32",
    "domain": "time",
    "domains": [
      "time",
      "health"
    ],
    "text": "أين يضيع وقتك أكثر مما تريد؟",
    "voi": 0.92,
    "burden": 0.3,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "الهاتف والتصفح دون هدف",
        "weights": {
          "time": 0.95,
          "thinking": 0.6
        },
        "tags": [
          "habit",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "تصفح بلا هدف",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.25
        },
        "follow": [
          "q34"
        ]
      },
      {
        "id": "b",
        "label": "التنقّل والانتظار والازدحام",
        "weights": {
          "time": 0.9,
          "environment": 0.8
        },
        "tags": [
          "place",
          "constraint",
          "time-block"
        ],
        "nodes": [
          {
            "label": "وقت تنقّل طويل",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.22
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "c",
        "label": "طلبات الآخرين المتقطّعة",
        "weights": {
          "time": 0.9,
          "relationships": 0.7
        },
        "tags": [
          "person",
          "constraint",
          "time-block"
        ],
        "nodes": [
          {
            "label": "طلبات تقاطعني",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.2
        },
        "follow": [
          "q35"
        ]
      },
      {
        "id": "d",
        "label": "راحة طويلة بعد التعب حتى يمر اليوم",
        "weights": {
          "time": 0.85,
          "health": 0.8
        },
        "tags": [
          "energy",
          "habit"
        ],
        "nodes": [
          {
            "label": "راحة طويلة بعد التعب",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.22
        },
        "follow": [
          "q20"
        ]
      }
    ]
  },
  {
    "id": "q33",
    "domain": "time",
    "domains": [
      "time",
      "goals",
      "health"
    ],
    "text": "ما الفرق الأهم بين يومك الحالي ويوم تتمناه؟",
    "voi": 0.88,
    "burden": 0.35,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "نوم واستيقاظ منتظمان وطاقة أهدأ",
        "weights": {
          "time": 0.9,
          "health": 0.9
        },
        "tags": [
          "habit",
          "value-health",
          "goal"
        ],
        "nodes": [
          {
            "label": "يوم منتظم النوم",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.2
        },
        "follow": [
          "q20"
        ]
      },
      {
        "id": "b",
        "label": "ساعة يومية محمية لهدفي",
        "weights": {
          "time": 0.95,
          "goals": 0.9
        },
        "tags": [
          "time-block",
          "goal",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "ساعة هدف يومية",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.22
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "c",
        "label": "عمل أقل استنزافاً ووقت أكثر لنفسي وعائلتي",
        "weights": {
          "time": 0.9,
          "work": 0.7,
          "relationships": 0.7
        },
        "tags": [
          "value-family",
          "value-freedom",
          "constraint"
        ],
        "nodes": [
          {
            "label": "توازن عمل وحياة",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.2
        },
        "follow": [
          "q08"
        ]
      },
      {
        "id": "d",
        "label": "دخل أفضل يجعل اليوم أسهل",
        "weights": {
          "time": 0.7,
          "money": 0.95,
          "goals": 0.7
        },
        "tags": [
          "money-pressure",
          "goal"
        ],
        "nodes": [
          {
            "label": "دخل يخفف اليوم",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-money-pressure",
          "delta": 0.2
        },
        "follow": [
          "q02"
        ]
      }
    ]
  },
  {
    "id": "q34",
    "domain": "time",
    "domains": [
      "time",
      "thinking"
    ],
    "text": "كيف يؤثر هاتفك في تركيزك ونومك وقراراتك؟",
    "voi": 0.85,
    "burden": 0.35,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "أفتحه تلقائياً كلما توقفت لحظة",
        "weights": {
          "time": 0.9,
          "thinking": 0.7
        },
        "tags": [
          "habit",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "فتح تلقائي للهاتف",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.24
        },
        "follow": [
          "q32"
        ]
      },
      {
        "id": "b",
        "label": "المقارنة بما أراه تفسد رضاي وقراراتي",
        "weights": {
          "time": 0.75,
          "thinking": 0.9
        },
        "tags": [
          "problem",
          "desire"
        ],
        "nodes": [
          {
            "label": "مقارنة عبر الهاتف",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-comparison",
          "delta": 0.22
        },
        "follow": [
          "q40"
        ]
      },
      {
        "id": "c",
        "label": "أستعمله للتعلم والعمل أكثر من الترفيه",
        "weights": {
          "time": 0.7,
          "learning": 0.8,
          "opportunities": 0.6
        },
        "tags": [
          "resource-unused",
          "skill"
        ],
        "nodes": [
          {
            "label": "هاتف للعمل والتعلم",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.18
        },
        "follow": [
          "q15"
        ]
      },
      {
        "id": "d",
        "label": "يؤخر نومي، وهو أثره الأكبر",
        "weights": {
          "time": 0.85,
          "health": 0.9
        },
        "tags": [
          "habit",
          "energy"
        ],
        "nodes": [
          {
            "label": "هاتف يؤخر النوم",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.22
        },
        "follow": [
          "q20"
        ]
      }
    ]
  },
  {
    "id": "q35",
    "domain": "time",
    "domains": [
      "time",
      "work",
      "relationships"
    ],
    "text": "ما الالتزام الذي يسرق وقتك ويمكن التفاوض عليه؟",
    "voi": 0.84,
    "burden": 0.4,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "ساعات عمل أو تنقّل طويلة",
        "weights": {
          "time": 0.9,
          "work": 0.8,
          "environment": 0.6
        },
        "tags": [
          "constraint",
          "time-block",
          "place"
        ],
        "nodes": [
          {
            "label": "ساعات وتنقّل طويلان",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.2
        },
        "follow": [
          "q49"
        ]
      },
      {
        "id": "b",
        "label": "مهام بيت أو عائلة أتحمّلها وحدي",
        "weights": {
          "time": 0.9,
          "relationships": 0.8
        },
        "tags": [
          "value-family",
          "constraint"
        ],
        "nodes": [
          {
            "label": "مهام عائلية وحدي",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-family-obligation",
          "delta": 0.2
        },
        "follow": [
          "q28"
        ]
      },
      {
        "id": "c",
        "label": "مواعيد قليلة القيمة",
        "weights": {
          "time": 0.85,
          "work": 0.6
        },
        "tags": [
          "behaviour-gap",
          "time-block"
        ],
        "nodes": [
          {
            "label": "مواعيد قليلة القيمة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.18
        },
        "follow": [
          "q37"
        ]
      },
      {
        "id": "d",
        "label": "لا شيء قابلاً للتفاوض، يجب حذف شيء آخر",
        "weights": {
          "time": 0.85,
          "goals": 0.7
        },
        "tags": [
          "constraint",
          "goal"
        ],
        "nodes": [
          {
            "label": "التزامات مزدحمة",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.2
        },
        "follow": [
          "q48"
        ]
      }
    ]
  },
  {
    "id": "q36",
    "domain": "time",
    "domains": [
      "time",
      "health",
      "relationships"
    ],
    "text": "كيف تقضي وقت فراغك؟ وهل يجدّدك فعلاً؟",
    "voi": 0.8,
    "burden": 0.3,
    "goalRel": 0.7,
    "options": [
      {
        "id": "a",
        "label": "خروج مع أشخاص أحبهم ويجدّدني",
        "weights": {
          "time": 0.8,
          "relationships": 0.85,
          "health": 0.6
        },
        "tags": [
          "support",
          "value-family",
          "desire"
        ],
        "nodes": [
          {
            "label": "وقت مع من أحب",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.18
        },
        "follow": [
          "q26"
        ]
      },
      {
        "id": "b",
        "label": "شاشات وترفيه وحدي لا يريحني",
        "weights": {
          "time": 0.9,
          "health": 0.6
        },
        "tags": [
          "habit",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "ترفيه شاشة مستنزف",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.2
        },
        "follow": [
          "q34"
        ]
      },
      {
        "id": "c",
        "label": "نوم وراحة لتعويض تعب الأسبوع",
        "weights": {
          "time": 0.8,
          "health": 0.9
        },
        "tags": [
          "energy",
          "constraint"
        ],
        "nodes": [
          {
            "label": "تعويض نوم",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.2
        },
        "follow": [
          "q20"
        ]
      },
      {
        "id": "d",
        "label": "هواية أو مشروع صغير أستمتع به",
        "weights": {
          "time": 0.8,
          "learning": 0.7,
          "opportunities": 0.6
        },
        "tags": [
          "skill",
          "desire",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "هواية أطوّرها",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.18
        },
        "follow": [
          "q06"
        ]
      }
    ]
  },
  {
    "id": "q37",
    "domain": "time",
    "domains": [
      "time",
      "thinking",
      "goals"
    ],
    "text": "ما المهمة المهمة التي تؤجّلها منذ مدة؟",
    "voi": 0.9,
    "burden": 0.4,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "خطوة مهنية أو تقديم على فرصة",
        "weights": {
          "time": 0.85,
          "work": 0.9,
          "goals": 0.8
        },
        "tags": [
          "behaviour-gap",
          "goal",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "خطوة مهنية مؤجلة",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.24
        },
        "follow": [
          "q38"
        ]
      },
      {
        "id": "b",
        "label": "ترتيب مال أو أوراق متراكمة",
        "weights": {
          "time": 0.85,
          "money": 0.8
        },
        "tags": [
          "behaviour-gap",
          "problem"
        ],
        "nodes": [
          {
            "label": "تراكم مال وأوراق",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.2
        },
        "follow": [
          "q03"
        ]
      },
      {
        "id": "c",
        "label": "بدء تعلّم أو مشروع صغير",
        "weights": {
          "time": 0.85,
          "learning": 0.85,
          "opportunities": 0.7
        },
        "tags": [
          "behaviour-gap",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "بدء مؤجل",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.22
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "d",
        "label": "محادثة صعبة مع شخص قريب أو في العمل",
        "weights": {
          "time": 0.8,
          "relationships": 0.9
        },
        "tags": [
          "conflict",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "محادثة صعبة مؤجلة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-relationship-strain",
          "delta": 0.22
        },
        "follow": [
          "q30"
        ]
      }
    ]
  },
  {
    "id": "q38",
    "domain": "thinking",
    "domains": [
      "thinking",
      "goals"
    ],
    "text": "ما القرار الذي تتردد فيه الآن أكثر؟",
    "voi": 0.93,
    "burden": 0.45,
    "goalRel": 0.95,
    "options": [
      {
        "id": "a",
        "label": "تغيير عمل أو قبول فرصة جديدة",
        "weights": {
          "thinking": 0.9,
          "work": 0.9,
          "money": 0.7
        },
        "tags": [
          "risk",
          "goal",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "قرار عمل متردد",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.25
        },
        "follow": [
          "q08",
          "q58"
        ]
      },
      {
        "id": "b",
        "label": "صرف مبلغ مهم على تعلّم أو أداة أو مشروع",
        "weights": {
          "thinking": 0.9,
          "money": 0.85,
          "learning": 0.7
        },
        "tags": [
          "risk",
          "money-pressure",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "قرار صرف مهم",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.22
        },
        "follow": [
          "q07"
        ]
      },
      {
        "id": "c",
        "label": "قرار عائلي أو عاطفي يغيّر التزاماتي",
        "weights": {
          "thinking": 0.9,
          "relationships": 0.9,
          "goals": 0.7
        },
        "tags": [
          "value-family",
          "conflict",
          "goal"
        ],
        "nodes": [
          {
            "label": "قرار عائلي كبير",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.22
        },
        "follow": [
          "q30"
        ]
      },
      {
        "id": "d",
        "label": "لا قرار واحداً، التردد عام",
        "weights": {
          "thinking": 0.95,
          "goals": 0.7
        },
        "tags": [
          "behaviour-gap",
          "problem"
        ],
        "nodes": [
          {
            "label": "تردد عام",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.25
        },
        "follow": [
          "q42"
        ]
      }
    ]
  },
  {
    "id": "q39",
    "domain": "thinking",
    "domains": [
      "thinking",
      "opportunities"
    ],
    "text": "ما الخوف الذي يمنعك من خطوة مفيدة؟",
    "voi": 0.89,
    "burden": 0.5,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "الفشل وخسارة مال أو وقت",
        "weights": {
          "thinking": 0.9,
          "money": 0.7,
          "opportunities": 0.6
        },
        "tags": [
          "risk",
          "constraint"
        ],
        "nodes": [
          {
            "label": "خوف الخسارة",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-risk-aversion",
          "delta": 0.24
        },
        "follow": [
          "q58"
        ]
      },
      {
        "id": "b",
        "label": "حكم الناس أو الإحراج",
        "weights": {
          "thinking": 0.9,
          "relationships": 0.7
        },
        "tags": [
          "risk",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "خوف حكم الناس",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-risk-aversion",
          "delta": 0.22
        },
        "follow": [
          "q31"
        ]
      },
      {
        "id": "c",
        "label": "اكتشاف أنني لست جيداً بما يكفي",
        "weights": {
          "thinking": 0.95,
          "learning": 0.7
        },
        "tags": [
          "problem",
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "شك في قدرتي",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.24
        },
        "follow": [
          "q42"
        ]
      },
      {
        "id": "d",
        "label": "نجاح الخطوة وما سيتطلبه من تغيير",
        "weights": {
          "thinking": 0.85,
          "goals": 0.8,
          "environment": 0.6
        },
        "tags": [
          "risk",
          "goal"
        ],
        "nodes": [
          {
            "label": "خوف تبعات التغيير",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.2
        },
        "follow": [
          "q48"
        ]
      }
    ]
  },
  {
    "id": "q40",
    "domain": "thinking",
    "domains": [
      "thinking",
      "goals"
    ],
    "text": "بمن تقارن نفسك عادة؟ وكيف يؤثر ذلك فيك؟",
    "voi": 0.82,
    "burden": 0.45,
    "goalRel": 0.75,
    "options": [
      {
        "id": "a",
        "label": "أشخاص في عمري تقدّموا مالياً أو مهنياً",
        "weights": {
          "thinking": 0.9,
          "money": 0.7,
          "work": 0.7
        },
        "tags": [
          "desire",
          "problem",
          "value-money"
        ],
        "nodes": [
          {
            "label": "مقارنة مهنية ومالية",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-comparison",
          "delta": 0.22
        },
        "follow": [
          "q44"
        ]
      },
      {
        "id": "b",
        "label": "ما أراه على الشاشات من حياة الآخرين",
        "weights": {
          "thinking": 0.9,
          "time": 0.6
        },
        "tags": [
          "desire",
          "habit"
        ],
        "nodes": [
          {
            "label": "مقارنة شاشات",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-comparison",
          "delta": 0.22
        },
        "follow": [
          "q34"
        ]
      },
      {
        "id": "c",
        "label": "نفسي قبل سنوات وما كنت أتوقعه",
        "weights": {
          "thinking": 0.85,
          "goals": 0.8
        },
        "tags": [
          "goal",
          "problem"
        ],
        "nodes": [
          {
            "label": "مقارنة بتوقعات قديمة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.18
        },
        "follow": [
          "q46"
        ]
      },
      {
        "id": "d",
        "label": "المقارنة تحفّزني أكثر مما تحبطني",
        "weights": {
          "thinking": 0.75,
          "goals": 0.8
        },
        "tags": [
          "desire",
          "goal",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "مقارنة تحفّزني",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.15
        },
        "follow": [
          "q47"
        ]
      }
    ]
  },
  {
    "id": "q41",
    "domain": "thinking",
    "domains": [
      "thinking",
      "learning"
    ],
    "text": "ما المعلومة التي تبحث عنها أو تتجنّب معرفتها؟",
    "voi": 0.85,
    "burden": 0.45,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "أبحث عن فرص ورواتب وطرق دخل",
        "weights": {
          "thinking": 0.8,
          "opportunities": 0.85,
          "money": 0.7
        },
        "tags": [
          "knowledge-gap",
          "opportunity",
          "desire"
        ],
        "nodes": [
          {
            "label": "بحث عن فرص دخل",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.18
        },
        "follow": [
          "q59"
        ]
      },
      {
        "id": "b",
        "label": "أتجنّب معرفة وضعي المالي بدقة",
        "weights": {
          "thinking": 0.9,
          "money": 0.9
        },
        "tags": [
          "behaviour-gap",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "تجنّب وضعي المالي",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.24
        },
        "follow": [
          "q03"
        ]
      },
      {
        "id": "c",
        "label": "أتجنّب تقييم مستواي أو صحتي",
        "weights": {
          "thinking": 0.9,
          "health": 0.7,
          "learning": 0.6
        },
        "tags": [
          "behaviour-gap",
          "risk"
        ],
        "nodes": [
          {
            "label": "تجنّب التقييم",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.22
        },
        "follow": [
          "q25"
        ]
      },
      {
        "id": "d",
        "label": "أبحث كثيراً ولا أحوّل المعلومة إلى فعل",
        "weights": {
          "thinking": 0.95,
          "time": 0.7
        },
        "tags": [
          "behaviour-gap",
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "بحث دون تنفيذ",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.24
        },
        "follow": [
          "q57"
        ]
      }
    ]
  },
  {
    "id": "q42",
    "domain": "thinking",
    "domains": [
      "thinking",
      "goals"
    ],
    "text": "ما الفكرة عن نفسك التي تحدّ اختياراتك؟",
    "voi": 0.9,
    "burden": 0.5,
    "goalRel": 0.88,
    "options": [
      {
        "id": "a",
        "label": "أنا لست ممن ينجحون في مشاريع خاصة",
        "weights": {
          "thinking": 0.95,
          "opportunities": 0.8
        },
        "tags": [
          "constraint",
          "problem"
        ],
        "nodes": [
          {
            "label": "صورة ذاتية تحدّني",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.24
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "b",
        "label": "فات الأوان أو بدأت متأخراً",
        "weights": {
          "thinking": 0.9,
          "goals": 0.8,
          "time": 0.6
        },
        "tags": [
          "problem",
          "desire"
        ],
        "nodes": [
          {
            "label": "شعور بالتأخر",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-comparison",
          "delta": 0.22
        },
        "follow": [
          "q46"
        ]
      },
      {
        "id": "c",
        "label": "يجب أن أتحمّل كل شيء وحدي",
        "weights": {
          "thinking": 0.9,
          "relationships": 0.8
        },
        "tags": [
          "value-freedom",
          "constraint"
        ],
        "nodes": [
          {
            "label": "أتحمّل كل شيء وحدي",
            "type": "value"
          }
        ],
        "hyp": {
          "id": "h-network-gap",
          "delta": 0.2
        },
        "follow": [
          "q31"
        ]
      },
      {
        "id": "d",
        "label": "لا فكرة مقيّدة، العوائق عملية",
        "weights": {
          "thinking": 0.75,
          "environment": 0.8,
          "money": 0.6
        },
        "tags": [
          "constraint"
        ],
        "nodes": [
          {
            "label": "عوائق عملية",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.18
        },
        "follow": [
          "q10"
        ]
      }
    ]
  },
  {
    "id": "q43",
    "domain": "thinking",
    "domains": [
      "thinking",
      "money",
      "time"
    ],
    "text": "عندما يضغط عليك المال أو الوقت، كيف تقرّر؟",
    "voi": 0.88,
    "burden": 0.4,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "أختار الأسرع والأرخص ولو لم يكن الأفضل",
        "weights": {
          "thinking": 0.9,
          "money": 0.85
        },
        "tags": [
          "money-pressure",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "قرار سريع تحت الضغط",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-stress-decision",
          "delta": 0.24
        },
        "follow": [
          "q04"
        ]
      },
      {
        "id": "b",
        "label": "أجمّد القرار حتى يفرض نفسه عليّ",
        "weights": {
          "thinking": 0.95,
          "time": 0.7
        },
        "tags": [
          "behaviour-gap",
          "problem"
        ],
        "nodes": [
          {
            "label": "تجميد قرار تحت الضغط",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-decision-block",
          "delta": 0.24
        },
        "follow": [
          "q38"
        ]
      },
      {
        "id": "c",
        "label": "أستشير شخصاً أثق به ثم أحسم",
        "weights": {
          "thinking": 0.85,
          "relationships": 0.8
        },
        "tags": [
          "support",
          "person"
        ],
        "nodes": [
          {
            "label": "استشارة أثق بها",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.2
        },
        "follow": [
          "q26"
        ]
      },
      {
        "id": "d",
        "label": "أرتّب الأولويات بهدوء وألتزم بها",
        "weights": {
          "thinking": 0.9,
          "goals": 0.8
        },
        "tags": [
          "skill",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "حسم منظم تحت الضغط",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.18
        },
        "follow": [
          "q44"
        ]
      }
    ]
  },
  {
    "id": "q44",
    "domain": "goals",
    "domains": [
      "goals",
      "money",
      "work"
    ],
    "text": "ما هدفك الأهم خلال السنة القادمة؟",
    "voi": 0.96,
    "burden": 0.35,
    "goalRel": 1.0,
    "options": [
      {
        "id": "a",
        "label": "رفع الدخل بما يغطي حاجاتي بهامش",
        "weights": {
          "goals": 0.95,
          "money": 0.95,
          "work": 0.7
        },
        "tags": [
          "goal",
          "value-money",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "رفع الدخل",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.25
        },
        "follow": [
          "q13",
          "q06"
        ]
      },
      {
        "id": "b",
        "label": "عمل أفضل بشروط وبيئة أريح",
        "weights": {
          "goals": 0.95,
          "work": 0.95,
          "health": 0.6
        },
        "tags": [
          "goal",
          "value-health"
        ],
        "nodes": [
          {
            "label": "عمل أفضل",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.22
        },
        "follow": [
          "q08"
        ]
      },
      {
        "id": "c",
        "label": "مهارة أو شهادة تغيّر مستقبلي",
        "weights": {
          "goals": 0.95,
          "learning": 0.95
        },
        "tags": [
          "goal",
          "value-learning",
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "مهارة للمستقبل",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.22
        },
        "follow": [
          "q14"
        ]
      },
      {
        "id": "d",
        "label": "استقرار صحي وعائلي ووقت متوازن",
        "weights": {
          "goals": 0.95,
          "health": 0.85,
          "relationships": 0.8
        },
        "tags": [
          "goal",
          "value-health",
          "value-family"
        ],
        "nodes": [
          {
            "label": "استقرار وتوازن",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.2
        },
        "follow": [
          "q33"
        ]
      }
    ]
  },
  {
    "id": "q45",
    "domain": "goals",
    "domains": [
      "goals",
      "thinking"
    ],
    "text": "لماذا يهمّك هدفك الأهم فعلاً؟",
    "voi": 0.91,
    "burden": 0.4,
    "goalRel": 0.95,
    "options": [
      {
        "id": "a",
        "label": "الحرية وألا أكون تحت ضغط أحد",
        "weights": {
          "goals": 0.9,
          "thinking": 0.8,
          "money": 0.6
        },
        "tags": [
          "value-freedom",
          "desire",
          "goal"
        ],
        "nodes": [
          {
            "label": "قيمة الحرية",
            "type": "value"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.22
        },
        "follow": [
          "q48"
        ]
      },
      {
        "id": "b",
        "label": "حماية عائلتي وحياة أكرم لهم",
        "weights": {
          "goals": 0.9,
          "relationships": 0.9
        },
        "tags": [
          "value-family",
          "goal"
        ],
        "nodes": [
          {
            "label": "قيمة العائلة",
            "type": "value"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.2
        },
        "follow": [
          "q28"
        ]
      },
      {
        "id": "c",
        "label": "إثبات قدرتي لنفسي قبل أي شخص",
        "weights": {
          "goals": 0.9,
          "thinking": 0.9
        },
        "tags": [
          "desire",
          "goal"
        ],
        "nodes": [
          {
            "label": "إثبات الذات",
            "type": "value"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.2
        },
        "follow": [
          "q42"
        ]
      },
      {
        "id": "d",
        "label": "راحة البال والصحة ووقت أعيشه",
        "weights": {
          "goals": 0.9,
          "health": 0.9,
          "time": 0.7
        },
        "tags": [
          "value-health",
          "value-freedom"
        ],
        "nodes": [
          {
            "label": "قيمة راحة البال",
            "type": "value"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.2
        },
        "follow": [
          "q33"
        ]
      }
    ]
  },
  {
    "id": "q46",
    "domain": "goals",
    "domains": [
      "goals",
      "learning"
    ],
    "text": "ما الهدف القديم الذي تركته وما زال يعود إليك؟",
    "voi": 0.85,
    "burden": 0.4,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "دراسة أو شهادة لم أكملها",
        "weights": {
          "goals": 0.85,
          "learning": 0.9
        },
        "tags": [
          "goal",
          "knowledge-gap",
          "desire"
        ],
        "nodes": [
          {
            "label": "شهادة لم أكملها",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.2
        },
        "follow": [
          "q19"
        ]
      },
      {
        "id": "b",
        "label": "مشروع أو عمل خاص لم يبدأ",
        "weights": {
          "goals": 0.9,
          "opportunities": 0.85,
          "money": 0.6
        },
        "tags": [
          "goal",
          "opportunity",
          "desire"
        ],
        "nodes": [
          {
            "label": "مشروع لم يبدأ",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.2
        },
        "follow": [
          "q57"
        ]
      },
      {
        "id": "c",
        "label": "هدف صحي أو رياضي انقطع",
        "weights": {
          "goals": 0.8,
          "health": 0.9
        },
        "tags": [
          "goal",
          "habit",
          "value-health"
        ],
        "nodes": [
          {
            "label": "هدف صحي انقطع",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.18
        },
        "follow": [
          "q21"
        ]
      },
      {
        "id": "d",
        "label": "لا هدف قديماً يطاردني",
        "weights": {
          "goals": 0.7,
          "thinking": 0.6
        },
        "tags": [
          "goal",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "أهدافي الحالية واضحة",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.15
        },
        "follow": [
          "q44"
        ]
      }
    ]
  },
  {
    "id": "q47",
    "domain": "goals",
    "domains": [
      "goals",
      "environment"
    ],
    "text": "بعد ثلاث سنوات، ما الصورة الجيدة لحياتك؟",
    "voi": 0.9,
    "burden": 0.4,
    "goalRel": 0.92,
    "options": [
      {
        "id": "a",
        "label": "دخل مستقر وسكن أريح ومال محفوظ",
        "weights": {
          "goals": 0.95,
          "money": 0.9,
          "environment": 0.7
        },
        "tags": [
          "goal",
          "value-money"
        ],
        "nodes": [
          {
            "label": "استقرار مالي وسكني",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.2
        },
        "follow": [
          "q05"
        ]
      },
      {
        "id": "b",
        "label": "مهنة أحترمها ومهارة مطلوبة",
        "weights": {
          "goals": 0.95,
          "work": 0.9,
          "learning": 0.8
        },
        "tags": [
          "goal",
          "value-learning",
          "skill"
        ],
        "nodes": [
          {
            "label": "مهنة ومهارة محترمة",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-goal-clarity",
          "delta": 0.2
        },
        "follow": [
          "q13"
        ]
      },
      {
        "id": "c",
        "label": "مشروعي أو دخلي الخاص",
        "weights": {
          "goals": 0.95,
          "opportunities": 0.9,
          "money": 0.8
        },
        "tags": [
          "goal",
          "value-freedom",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "دخل خاص",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.2
        },
        "follow": [
          "q59"
        ]
      },
      {
        "id": "d",
        "label": "حياة عائلية مستقرة ووقت وصحة متوازنة",
        "weights": {
          "goals": 0.9,
          "relationships": 0.9,
          "health": 0.8
        },
        "tags": [
          "goal",
          "value-family",
          "value-health"
        ],
        "nodes": [
          {
            "label": "استقرار عائلي وصحي",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.18
        },
        "follow": [
          "q28"
        ]
      }
    ]
  },
  {
    "id": "q48",
    "domain": "goals",
    "domains": [
      "goals",
      "time",
      "money"
    ],
    "text": "ما التضحية التي تقبلها لهدفك؟ وما التي ترفضها؟",
    "voi": 0.89,
    "burden": 0.45,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "أقبل تقليل الترفيه والمصاريف مؤقتاً",
        "weights": {
          "goals": 0.9,
          "money": 0.8
        },
        "tags": [
          "goal",
          "experiment-ready",
          "habit"
        ],
        "nodes": [
          {
            "label": "تقليل مصاريف مؤقتاً",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.2
        },
        "follow": [
          "q03"
        ]
      },
      {
        "id": "b",
        "label": "أقبل وقتاً يومياً ثابتاً ولو صغيراً",
        "weights": {
          "goals": 0.9,
          "time": 0.9
        },
        "tags": [
          "time-block",
          "habit",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "وقت يومي للهدف",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.22
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "c",
        "label": "لا أقبل ضرراً لصحتي أو عائلتي",
        "weights": {
          "goals": 0.85,
          "health": 0.9,
          "relationships": 0.85
        },
        "tags": [
          "value-health",
          "value-family",
          "constraint"
        ],
        "nodes": [
          {
            "label": "حدود لا تُمس",
            "type": "value"
          }
        ],
        "hyp": {
          "id": "h-value-conflict",
          "delta": 0.22
        },
        "follow": [
          "q45"
        ]
      },
      {
        "id": "d",
        "label": "لا أقبل مخاطرة مالية كبيرة",
        "weights": {
          "goals": 0.8,
          "money": 0.9,
          "thinking": 0.7
        },
        "tags": [
          "risk",
          "constraint",
          "value-money"
        ],
        "nodes": [
          {
            "label": "حدّ مخاطرة مالية",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-risk-aversion",
          "delta": 0.22
        },
        "follow": [
          "q58"
        ]
      }
    ]
  },
  {
    "id": "q49",
    "domain": "environment",
    "domains": [
      "environment",
      "money",
      "time"
    ],
    "text": "كيف يؤثر سكنك في مالك ووقتك وفرصك؟",
    "voi": 0.88,
    "burden": 0.35,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "السكن مريح وقريب لكنه مكلف",
        "weights": {
          "environment": 0.9,
          "money": 0.85,
          "time": 0.6
        },
        "tags": [
          "place",
          "constraint",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "سكن قريب مكلف",
            "type": "place"
          }
        ],
        "hyp": {
          "id": "h-fixed-costs",
          "delta": 0.2
        },
        "follow": [
          "q04"
        ]
      },
      {
        "id": "b",
        "label": "السكن رخيص أو عائلي لكنه بعيد عن الفرص",
        "weights": {
          "environment": 0.9,
          "time": 0.8,
          "opportunities": 0.6
        },
        "tags": [
          "place",
          "value-family",
          "constraint"
        ],
        "nodes": [
          {
            "label": "سكن بعيد عن الفرص",
            "type": "place"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.22
        },
        "follow": [
          "q51"
        ]
      },
      {
        "id": "c",
        "label": "لا خصوصية أو هدوء كافٍ",
        "weights": {
          "environment": 0.9,
          "health": 0.7,
          "learning": 0.6
        },
        "tags": [
          "place",
          "problem",
          "energy"
        ],
        "nodes": [
          {
            "label": "لا هدوء ولا خصوصية",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.24
        },
        "follow": [
          "q50"
        ]
      },
      {
        "id": "d",
        "label": "سكني مناسب ولا مشكلة أساسية فيه",
        "weights": {
          "environment": 0.7,
          "goals": 0.6
        },
        "tags": [
          "resource-unused",
          "place"
        ],
        "nodes": [
          {
            "label": "سكن يدعمني",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-environment-support",
          "delta": 0.15
        },
        "follow": [
          "q52"
        ]
      }
    ]
  },
  {
    "id": "q50",
    "domain": "environment",
    "domains": [
      "environment",
      "learning",
      "work"
    ],
    "text": "ما الأداة أو المساحة التي ينقصك وجودها؟",
    "voi": 0.86,
    "burden": 0.3,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "حاسوب أو هاتف أفضل للتعلم والعمل",
        "weights": {
          "environment": 0.9,
          "learning": 0.8,
          "money": 0.6
        },
        "tags": [
          "resource-unused",
          "constraint",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "جهاز مناسب",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.2
        },
        "follow": [
          "q07"
        ]
      },
      {
        "id": "b",
        "label": "مكان هادئ ثابت أعمل أو أتعلم فيه",
        "weights": {
          "environment": 0.95,
          "learning": 0.7,
          "time": 0.6
        },
        "tags": [
          "place",
          "constraint"
        ],
        "nodes": [
          {
            "label": "مساحة هادئة",
            "type": "place"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.22
        },
        "follow": [
          "q49"
        ]
      },
      {
        "id": "c",
        "label": "وسيلة نقل تختصر وقتي وتوسّع فرصي",
        "weights": {
          "environment": 0.9,
          "time": 0.8,
          "opportunities": 0.7
        },
        "tags": [
          "place",
          "resource-unused",
          "constraint"
        ],
        "nodes": [
          {
            "label": "وسيلة نقل",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.2
        },
        "follow": [
          "q32"
        ]
      },
      {
        "id": "d",
        "label": "أدواتي كافية، النقص في الوقت أو الخطة",
        "weights": {
          "environment": 0.7,
          "time": 0.8,
          "thinking": 0.6
        },
        "tags": [
          "resource-unused",
          "constraint"
        ],
        "nodes": [
          {
            "label": "أدوات كافية لا أستغلها",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.18
        },
        "follow": [
          "q37"
        ]
      }
    ]
  },
  {
    "id": "q51",
    "domain": "environment",
    "domains": [
      "environment",
      "opportunities",
      "work"
    ],
    "text": "كيف تقيّم مدينتك أو حيّك من حيث الفرص؟",
    "voi": 0.87,
    "burden": 0.3,
    "goalRel": 0.85,
    "options": [
      {
        "id": "a",
        "label": "فرص كثيرة لكن المنافسة والكلفة عاليتان",
        "weights": {
          "environment": 0.9,
          "opportunities": 0.8,
          "money": 0.6
        },
        "tags": [
          "place",
          "opportunity",
          "risk"
        ],
        "nodes": [
          {
            "label": "سوق تنافسي",
            "type": "place"
          }
        ],
        "hyp": {
          "id": "h-opportunity-ready",
          "delta": 0.18
        },
        "follow": [
          "q59"
        ]
      },
      {
        "id": "b",
        "label": "فرص قليلة وأحتاج التنقّل أو العمل عن بُعد",
        "weights": {
          "environment": 0.9,
          "opportunities": 0.7,
          "learning": 0.6
        },
        "tags": [
          "place",
          "constraint",
          "knowledge-gap"
        ],
        "nodes": [
          {
            "label": "فرص محلية قليلة",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.24
        },
        "follow": [
          "q14"
        ]
      },
      {
        "id": "c",
        "label": "أعرف أماكن وأشخاصاً تبدأ منهم فرصة",
        "weights": {
          "environment": 0.85,
          "opportunities": 0.9,
          "relationships": 0.7
        },
        "tags": [
          "place",
          "person",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "نقاط بداية حولي",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.22
        },
        "follow": [
          "q55"
        ]
      },
      {
        "id": "d",
        "label": "لا أعرف خريطة الفرص حولي",
        "weights": {
          "environment": 0.8,
          "learning": 0.7
        },
        "tags": [
          "knowledge-gap",
          "place"
        ],
        "nodes": [
          {
            "label": "خريطة فرص لا أعرفها",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.2
        },
        "follow": [
          "q59"
        ]
      }
    ]
  },
  {
    "id": "q52",
    "domain": "environment",
    "domains": [
      "environment",
      "thinking"
    ],
    "text": "كيف يؤثر تنظيم محيطك وأوراقك في يومك؟",
    "voi": 0.79,
    "burden": 0.3,
    "goalRel": 0.7,
    "options": [
      {
        "id": "a",
        "label": "الفوضى تضيّع وقتي وتجعلني أنسى",
        "weights": {
          "environment": 0.9,
          "time": 0.7,
          "thinking": 0.6
        },
        "tags": [
          "habit",
          "problem"
        ],
        "nodes": [
          {
            "label": "فوضى حولي",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.2
        },
        "follow": [
          "q37"
        ]
      },
      {
        "id": "b",
        "label": "محيطي منظم بما يكفي ولا يعيقني",
        "weights": {
          "environment": 0.7,
          "goals": 0.5
        },
        "tags": [
          "resource-unused",
          "habit"
        ],
        "nodes": [
          {
            "label": "محيط منظم",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-environment-support",
          "delta": 0.15
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "c",
        "label": "أوراقي والتزاماتي مبعثرة",
        "weights": {
          "environment": 0.85,
          "money": 0.6,
          "thinking": 0.6
        },
        "tags": [
          "problem",
          "behaviour-gap"
        ],
        "nodes": [
          {
            "label": "أوراق مبعثرة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.18
        },
        "follow": [
          "q41"
        ]
      },
      {
        "id": "d",
        "label": "أحتاج نظاماً بسيطاً على الهاتف يجمع كل شيء",
        "weights": {
          "environment": 0.8,
          "time": 0.7,
          "learning": 0.5
        },
        "tags": [
          "experiment-ready",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "نظام تنظيم بسيط",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.18
        },
        "follow": [
          "q57"
        ]
      }
    ]
  },
  {
    "id": "q53",
    "domain": "environment",
    "domains": [
      "environment",
      "relationships",
      "health"
    ],
    "text": "كيف تؤثر عادات من حولك في عاداتك؟",
    "voi": 0.85,
    "burden": 0.4,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "محيطي يدفعني للعمل والتطوّر",
        "weights": {
          "environment": 0.85,
          "relationships": 0.8,
          "goals": 0.6
        },
        "tags": [
          "support",
          "person",
          "habit"
        ],
        "nodes": [
          {
            "label": "محيط يحفّزني",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-support-available",
          "delta": 0.2
        },
        "follow": [
          "q29"
        ]
      },
      {
        "id": "b",
        "label": "محيطي يجرّني للسهر أو الصرف أو الكسل",
        "weights": {
          "environment": 0.9,
          "health": 0.7,
          "money": 0.6
        },
        "tags": [
          "habit",
          "conflict",
          "person"
        ],
        "nodes": [
          {
            "label": "محيط يجرّني لعادات ضارة",
            "type": "problem"
          }
        ],
        "hyp": {
          "id": "h-environment-drag",
          "delta": 0.24
        },
        "follow": [
          "q22"
        ]
      },
      {
        "id": "c",
        "label": "لا أحد حولي يشاركني هدفي",
        "weights": {
          "environment": 0.85,
          "relationships": 0.8,
          "goals": 0.7
        },
        "tags": [
          "constraint",
          "person"
        ],
        "nodes": [
          {
            "label": "لا رفيق هدف",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-network-gap",
          "delta": 0.22
        },
        "follow": [
          "q26"
        ]
      },
      {
        "id": "d",
        "label": "أؤثر فيهم أكثر مما يؤثرون فيّ",
        "weights": {
          "environment": 0.75,
          "relationships": 0.7
        },
        "tags": [
          "skill",
          "resource-unused"
        ],
        "nodes": [
          {
            "label": "أؤثر في محيطي",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.15
        },
        "follow": [
          "q56"
        ]
      }
    ]
  },
  {
    "id": "q54",
    "domain": "environment",
    "domains": [
      "environment",
      "time"
    ],
    "text": "ما التغيير الصغير حولك الذي قد يغيّر يومك؟",
    "voi": 0.84,
    "burden": 0.3,
    "goalRel": 0.8,
    "options": [
      {
        "id": "a",
        "label": "مكان ثابت للتعلم أو العمل ولو ركن صغير",
        "weights": {
          "environment": 0.9,
          "learning": 0.7,
          "time": 0.6
        },
        "tags": [
          "place",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "ركن عمل ثابت",
            "type": "place"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.2
        },
        "follow": [
          "q50"
        ]
      },
      {
        "id": "b",
        "label": "إبعاد الهاتف عن مكان النوم",
        "weights": {
          "environment": 0.85,
          "health": 0.9,
          "time": 0.6
        },
        "tags": [
          "habit",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "هاتف بعيد عن النوم",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-habit-gap",
          "delta": 0.2
        },
        "follow": [
          "q20"
        ]
      },
      {
        "id": "c",
        "label": "تجهيز أغراضي وملابسي قبل النوم",
        "weights": {
          "environment": 0.8,
          "time": 0.8
        },
        "tags": [
          "habit",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "تجهيز قبل النوم",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.18
        },
        "follow": [
          "q33"
        ]
      },
      {
        "id": "d",
        "label": "تغيير طريق أو توقيت يختصر التنقّل",
        "weights": {
          "environment": 0.85,
          "time": 0.9
        },
        "tags": [
          "place",
          "time-block",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "طريق أقصر",
            "type": "place"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.18
        },
        "follow": [
          "q32"
        ]
      }
    ]
  },
  {
    "id": "q55",
    "domain": "opportunities",
    "domains": [
      "opportunities",
      "work"
    ],
    "text": "ما الفرصة أمامك الآن ولم تستغلها بعد؟",
    "voi": 0.95,
    "burden": 0.35,
    "goalRel": 0.95,
    "options": [
      {
        "id": "a",
        "label": "عرض عمل أو ساعات إضافية متاحة",
        "weights": {
          "opportunities": 0.95,
          "work": 0.85,
          "money": 0.7
        },
        "tags": [
          "opportunity",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "عرض عمل متاح",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-opportunity-ready",
          "delta": 0.25
        },
        "follow": [
          "q12"
        ]
      },
      {
        "id": "b",
        "label": "زبائن طلبوا خدمة أستطيع تقديمها",
        "weights": {
          "opportunities": 0.95,
          "money": 0.85,
          "relationships": 0.7
        },
        "tags": [
          "opportunity",
          "person",
          "skill"
        ],
        "nodes": [
          {
            "label": "طلب خدمة قائم",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.25
        },
        "follow": [
          "q06",
          "q59"
        ]
      },
      {
        "id": "c",
        "label": "دورة أو تعلّم مجاني أو رخيص متاح",
        "weights": {
          "opportunities": 0.9,
          "learning": 0.9
        },
        "tags": [
          "opportunity",
          "knowledge-gap",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "تعلّم متاح",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.2
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "d",
        "label": "لا فرصة واضحة، أحتاج أن أصنع أول فرصة",
        "weights": {
          "opportunities": 0.85,
          "thinking": 0.7
        },
        "tags": [
          "knowledge-gap",
          "goal",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "أصنع أول فرصة",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.2
        },
        "follow": [
          "q57"
        ]
      }
    ]
  },
  {
    "id": "q56",
    "domain": "opportunities",
    "domains": [
      "opportunities",
      "relationships"
    ],
    "text": "من يمكن أن يفتح لك باباً لو تواصلت معه بذكاء؟",
    "voi": 0.92,
    "burden": 0.4,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "مدير أو صاحب عمل يعرف جودة عملي",
        "weights": {
          "opportunities": 0.9,
          "work": 0.85,
          "relationships": 0.7
        },
        "tags": [
          "person",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "صاحب عمل يعرفني",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.22
        },
        "follow": [
          "q09"
        ]
      },
      {
        "id": "b",
        "label": "صديق أو قريب يعمل في مجال أريده",
        "weights": {
          "opportunities": 0.9,
          "relationships": 0.85
        },
        "tags": [
          "person",
          "opportunity",
          "support"
        ],
        "nodes": [
          {
            "label": "معرفة داخل المجال",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-network-gap",
          "delta": 0.18
        },
        "follow": [
          "q29"
        ]
      },
      {
        "id": "c",
        "label": "زبون راضٍ يمكن أن يرشّحني",
        "weights": {
          "opportunities": 0.9,
          "money": 0.75,
          "relationships": 0.7
        },
        "tags": [
          "person",
          "opportunity",
          "skill"
        ],
        "nodes": [
          {
            "label": "زبون يرشّحني",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.22
        },
        "follow": [
          "q59"
        ]
      },
      {
        "id": "d",
        "label": "لا أعرف شخصاً كهذا بعد",
        "weights": {
          "opportunities": 0.8,
          "relationships": 0.8
        },
        "tags": [
          "knowledge-gap",
          "person",
          "constraint"
        ],
        "nodes": [
          {
            "label": "لا شخص معروف بعد",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-network-gap",
          "delta": 0.22
        },
        "follow": [
          "q53"
        ]
      }
    ]
  },
  {
    "id": "q57",
    "domain": "opportunities",
    "domains": [
      "opportunities",
      "goals",
      "time"
    ],
    "text": "ما التجربة الصغيرة التي تختبرها في سبعة أيام؟",
    "voi": 0.94,
    "burden": 0.3,
    "goalRel": 0.95,
    "options": [
      {
        "id": "a",
        "label": "عرض خدمتي على عدد صغير من الناس",
        "weights": {
          "opportunities": 0.95,
          "money": 0.8,
          "work": 0.7
        },
        "tags": [
          "experiment-ready",
          "skill",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "اختبار عرض خدمة",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.25
        },
        "follow": [
          "q06"
        ]
      },
      {
        "id": "b",
        "label": "التقديم على فرصتين أو ثلاث ومتابعة الرد",
        "weights": {
          "opportunities": 0.9,
          "work": 0.9
        },
        "tags": [
          "experiment-ready",
          "goal"
        ],
        "nodes": [
          {
            "label": "اختبار سوق العمل",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.22
        },
        "follow": [
          "q13"
        ]
      },
      {
        "id": "c",
        "label": "15 دقيقة تعلّم أو ادخار صغير كل يوم",
        "weights": {
          "opportunities": 0.8,
          "learning": 0.85,
          "time": 0.8
        },
        "tags": [
          "experiment-ready",
          "habit",
          "time-block"
        ],
        "nodes": [
          {
            "label": "تجربة عادة أسبوع",
            "type": "habit"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.22
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "d",
        "label": "لا أستطيع الالتزام حتى بتجربة أسبوع الآن",
        "weights": {
          "opportunities": 0.75,
          "health": 0.8,
          "time": 0.8
        },
        "tags": [
          "constraint",
          "energy"
        ],
        "nodes": [
          {
            "label": "لا طاقة لتجربة الآن",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-energy-limit",
          "delta": 0.22
        },
        "follow": [
          "q20"
        ]
      }
    ]
  },
  {
    "id": "q58",
    "domain": "opportunities",
    "domains": [
      "opportunities",
      "thinking",
      "money"
    ],
    "text": "ما المخاطرة المحسوبة التي تقبلها لفرصة أفضل؟",
    "voi": 0.9,
    "burden": 0.45,
    "goalRel": 0.9,
    "options": [
      {
        "id": "a",
        "label": "أصرف مبلغاً محدوداً على تعلّم أو أداة",
        "weights": {
          "opportunities": 0.85,
          "money": 0.8,
          "learning": 0.8
        },
        "tags": [
          "risk",
          "experiment-ready",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "صرف محدود",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-risk-aversion",
          "delta": 0.15
        },
        "follow": [
          "q07"
        ]
      },
      {
        "id": "b",
        "label": "أجرّب عملاً جانبياً دون ترك عملي",
        "weights": {
          "opportunities": 0.95,
          "work": 0.8,
          "money": 0.7
        },
        "tags": [
          "risk",
          "experiment-ready",
          "skill"
        ],
        "nodes": [
          {
            "label": "تجربة جانبية آمنة",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-experiment-ready",
          "delta": 0.22
        },
        "follow": [
          "q12"
        ]
      },
      {
        "id": "c",
        "label": "أغيّر عملي إذا وُجد عرض مكتوب أفضل",
        "weights": {
          "opportunities": 0.9,
          "work": 0.9,
          "money": 0.7
        },
        "tags": [
          "risk",
          "goal"
        ],
        "nodes": [
          {
            "label": "تغيير عمل بعرض واضح",
            "type": "goal"
          }
        ],
        "hyp": {
          "id": "h-risk-aversion",
          "delta": 0.12
        },
        "follow": [
          "q38"
        ]
      },
      {
        "id": "d",
        "label": "لا مخاطرة حتى يستقر دخلي ومالي المحفوظ",
        "weights": {
          "opportunities": 0.75,
          "money": 0.9
        },
        "tags": [
          "risk",
          "constraint",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "استقرار قبل المخاطرة",
            "type": "constraint"
          }
        ],
        "hyp": {
          "id": "h-money-pressure",
          "delta": 0.22
        },
        "follow": [
          "q05"
        ]
      }
    ]
  },
  {
    "id": "q59",
    "domain": "opportunities",
    "domains": [
      "opportunities",
      "environment",
      "money"
    ],
    "text": "ما الحاجة حولك التي لا يلبّيها أحد جيداً؟",
    "voi": 0.93,
    "burden": 0.4,
    "goalRel": 0.92,
    "options": [
      {
        "id": "a",
        "label": "خدمة في مهنتي يطلبها الناس بجودة",
        "weights": {
          "opportunities": 0.95,
          "work": 0.85,
          "money": 0.8
        },
        "tags": [
          "opportunity",
          "skill",
          "place"
        ],
        "nodes": [
          {
            "label": "طلب محلي لا يُلبّى",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-unused-resource",
          "delta": 0.25
        },
        "follow": [
          "q55"
        ]
      },
      {
        "id": "b",
        "label": "منتج أو خدمة صغيرة لحيّي أو مدينتي",
        "weights": {
          "opportunities": 0.9,
          "environment": 0.85,
          "money": 0.75
        },
        "tags": [
          "opportunity",
          "place"
        ],
        "nodes": [
          {
            "label": "حاجة حيّ أو مدينة",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-opportunity-ready",
          "delta": 0.2
        },
        "follow": [
          "q51"
        ]
      },
      {
        "id": "c",
        "label": "مهارة رقمية يحتاجها أصحاب أعمال صغار",
        "weights": {
          "opportunities": 0.9,
          "learning": 0.8,
          "money": 0.75
        },
        "tags": [
          "opportunity",
          "knowledge-gap",
          "skill"
        ],
        "nodes": [
          {
            "label": "حاجة رقمية لأعمال صغيرة",
            "type": "opportunity"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.2
        },
        "follow": [
          "q14"
        ]
      },
      {
        "id": "d",
        "label": "لا ألاحظ طلباً واضحاً، أحتاج أن أراقب وأسأل",
        "weights": {
          "opportunities": 0.8,
          "learning": 0.7
        },
        "tags": [
          "knowledge-gap",
          "experiment-ready"
        ],
        "nodes": [
          {
            "label": "أراقب طلب السوق",
            "type": "knowledge"
          }
        ],
        "hyp": {
          "id": "h-knowledge-gap",
          "delta": 0.2
        },
        "follow": [
          "q41"
        ]
      }
    ]
  },
  {
    "id": "q60",
    "domain": "opportunities",
    "domains": [
      "opportunities",
      "goals"
    ],
    "text": "لو توفّر لك شيء واحد الآن، ما الذي يفتح أكبر باب؟",
    "voi": 0.95,
    "burden": 0.35,
    "goalRel": 0.95,
    "options": [
      {
        "id": "a",
        "label": "مبلغ محدد أستثمره في خطوة واضحة",
        "weights": {
          "opportunities": 0.9,
          "money": 0.95,
          "goals": 0.8
        },
        "tags": [
          "resource-unused",
          "goal",
          "money-pressure"
        ],
        "nodes": [
          {
            "label": "تمويل خطوة واضحة",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-money-pressure",
          "delta": 0.2
        },
        "follow": [
          "q07"
        ]
      },
      {
        "id": "b",
        "label": "وقت محمي يومياً لعدة أشهر",
        "weights": {
          "opportunities": 0.9,
          "time": 0.95,
          "learning": 0.7
        },
        "tags": [
          "time-block",
          "resource-unused",
          "goal"
        ],
        "nodes": [
          {
            "label": "وقت محمي",
            "type": "resource"
          }
        ],
        "hyp": {
          "id": "h-time-leak",
          "delta": 0.22
        },
        "follow": [
          "q18"
        ]
      },
      {
        "id": "c",
        "label": "شخص يرشدني أو يرشّحني لفرصة حقيقية",
        "weights": {
          "opportunities": 0.95,
          "relationships": 0.9
        },
        "tags": [
          "person",
          "support",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "مرشد أو مرشّح",
            "type": "person"
          }
        ],
        "hyp": {
          "id": "h-network-gap",
          "delta": 0.22
        },
        "follow": [
          "q56"
        ]
      },
      {
        "id": "d",
        "label": "مهارة واحدة متقنة أبيعها بثقة",
        "weights": {
          "opportunities": 0.95,
          "learning": 0.95,
          "work": 0.8
        },
        "tags": [
          "skill",
          "goal",
          "opportunity"
        ],
        "nodes": [
          {
            "label": "مهارة أبيعها بثقة",
            "type": "skill"
          }
        ],
        "hyp": {
          "id": "h-skill-gap",
          "delta": 0.24
        },
        "follow": [
          "q14"
        ]
      }
    ]
  }
];

if (typeof window !== 'undefined') {
  window.QUESTIONS = QUESTIONS;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = QUESTIONS;
}
