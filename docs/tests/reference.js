// Reference values from tools/crosscheck.py, an independent pandas implementation. Do not edit.
export const REFERENCE = {
 "rows": 607,
 "cols": 24,
 "types": {
  "submission_id": "text",
  "enumerator": "categorical",
  "region": "categorical",
  "start_time": "datetime",
  "end_time": "datetime",
  "respondent_age": "numeric",
  "sex": "categorical",
  "household_size": "numeric",
  "monthly_income": "numeric",
  "food_expenditure": "numeric",
  "distance_to_clinic_km": "numeric",
  "q5_1": "numeric",
  "q5_2": "numeric",
  "q5_3": "numeric",
  "q5_4": "numeric",
  "q5_5": "numeric",
  "q5_6": "numeric",
  "q5_7": "numeric",
  "q5_8": "numeric",
  "latitude": "numeric",
  "longitude": "numeric",
  "weight": "numeric",
  "notes": "categorical",
  "survey_version": "categorical"
 },
 "exactDuplicates": 4,
 "reusedIds": 2,
 "reusedRows": 4,
 "missingIds": 0,
 "sameAnswers": 3,
 "codes": {
  "monthly_income": {
   "-99": 15
  },
  "distance_to_clinic_km": {
   "999": 8
  }
 },
 "textInNumeric": {
  "household_size": 3
 },
 "spelling": {
  "sex": 15
 },
 "duration": {
  "median": 37.46666666666667,
  "q1": 30.7,
  "q3": 45.483333333333334,
  "n": 605,
  "negative": 2,
  "short": 39,
  "long": 3
 },
 "batteries": {
  "q5_": {
   "items": 8,
   "complete": 607,
   "straight": 50
  }
 },
 "gps": {
  "invalid": 1,
  "zero": 3,
  "clustered": 34,
  "clusters": 3
 },
 "interviewers": {
  "E01": {
   "n": 51,
   "medianMinutes": 41.15,
   "quickRate": 0.0,
   "straightRate": 0.0,
   "missingRate": 0.06343713956170703,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 1.0,
    "missing": 0.7660082030153519,
    "gps": 1.0
   }
  },
  "E02": {
   "n": 50,
   "medianMinutes": 39.625,
   "quickRate": 0.0,
   "straightRate": 0.02,
   "missingRate": 0.06588235294117648,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 0.989990189505375,
    "missing": 0.6575752089158682,
    "gps": 1.0
   }
  },
  "E03": {
   "n": 50,
   "medianMinutes": 42.233333333333334,
   "quickRate": 0.0,
   "straightRate": 0.02,
   "missingRate": 0.06823529411764706,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 0.989990189505375,
    "missing": 0.5429574074994492,
    "gps": 1.0
   }
  },
  "E04": {
   "n": 52,
   "medianMinutes": 37.09166666666667,
   "quickRate": 0.0,
   "straightRate": 0.0,
   "missingRate": 0.06787330316742081,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 1.0,
    "missing": 0.5616193815989187,
    "gps": 1.0
   }
  },
  "E05": {
   "n": 50,
   "medianMinutes": 40.525,
   "quickRate": 0.0,
   "straightRate": 0.04,
   "missingRate": 0.07647058823529412,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 0.9368816994483341,
    "missing": 0.18005453314846911,
    "gps": 1.0
   }
  },
  "E06": {
   "n": 50,
   "medianMinutes": 37.916666666666664,
   "quickRate": 0.0,
   "straightRate": 0.0,
   "missingRate": 0.07411764705882352,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 1.0,
    "missing": 0.2657087589924467,
    "gps": 1.0
   }
  },
  "E07": {
   "n": 50,
   "medianMinutes": 10.241666666666667,
   "quickRate": 1.0,
   "straightRate": 0.88,
   "missingRate": 0.06,
   "sharedGpsRate": 0.68,
   "flags": [
    "fast",
    "straightlining",
    "gps"
   ],
   "p": {
    "fast": 0.0,
    "straightlining": 3.931685069100643e-80,
    "missing": 0.877603421780959,
    "gps": 0.0
   }
  },
  "E08": {
   "n": 52,
   "medianMinutes": 36.733333333333334,
   "quickRate": 0.0,
   "straightRate": 0.038461538461538464,
   "missingRate": 0.07692307692307693,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 0.9463306746752927,
    "missing": 0.15975550653780812,
    "gps": 1.0
   }
  },
  "E09": {
   "n": 50,
   "medianMinutes": 36.40833333333333,
   "quickRate": 0.0,
   "straightRate": 0.0,
   "missingRate": 0.06352941176470588,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 1.0,
    "missing": 0.7600820437673331,
    "gps": 1.0
   }
  },
  "E10": {
   "n": 51,
   "medianMinutes": 38.55,
   "quickRate": 0.0,
   "straightRate": 0.0,
   "missingRate": 0.07381776239907728,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 1.0,
    "missing": 0.2753269608119103,
    "gps": 1.0
   }
  },
  "E11": {
   "n": 51,
   "medianMinutes": 41.95,
   "quickRate": 0.0,
   "straightRate": 0.0,
   "missingRate": 0.06920415224913495,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 1.0,
    "missing": 0.4939181573809511,
    "gps": 1.0
   }
  },
  "E12": {
   "n": 50,
   "medianMinutes": 37.83333333333333,
   "quickRate": 0.0,
   "straightRate": 0.0,
   "missingRate": 0.06470588235294118,
   "sharedGpsRate": 0.0,
   "flags": [],
   "p": {
    "fast": 1.0,
    "straightlining": 1.0,
    "missing": 0.7108463392687323,
    "gps": 1.0
   }
  }
 },
 "icc": {
  "respondent_age": {
   "rho": -0.007567234911821844,
   "F": 0.6201066153825202,
   "p": 0.8124003872527342,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": -0.007852005026095187,
    "F": 0.6059565205927835,
    "p": 0.7732392280337288,
    "d1": 8,
    "d2": 595
   }
  },
  "household_size": {
   "rho": -0.007670124023786603,
   "F": 0.6168879220221053,
   "p": 0.8151730822163876,
   "k": 12,
   "N": 604,
   "adjusted": {
    "rho": -0.009475038329076412,
    "F": 0.5276439410838624,
    "p": 0.836041438870087,
    "d1": 8,
    "d2": 592
   }
  },
  "monthly_income": {
   "rho": -0.003313168136438052,
   "F": 0.8371026281967954,
   "p": 0.6028420295039627,
   "k": 12,
   "N": 592,
   "adjusted": {
    "rho": -0.0014746969064169313,
    "F": 0.927380373216206,
    "p": 0.4931070394156577,
    "d1": 8,
    "d2": 580
   }
  },
  "food_expenditure": {
   "rho": -0.010755336331532446,
   "F": 0.5932056676337226,
   "p": 0.8347884235407415,
   "k": 12,
   "N": 459,
   "adjusted": {
    "rho": -0.010218345778746389,
    "F": 0.6140566822286789,
    "p": 0.7662657659340912,
    "d1": 8,
    "d2": 447
   }
  },
  "distance_to_clinic_km": {
   "rho": 0.00029666303940376575,
   "F": 1.0148117022872225,
   "p": 0.4313954443487491,
   "k": 12,
   "N": 599,
   "adjusted": {
    "rho": 0.0005838645363042684,
    "F": 1.0291517391408966,
    "p": 0.41250003720781625,
    "d1": 8,
    "d2": 587
   }
  },
  "q5_1": {
   "rho": 0.09992196521927253,
   "F": 6.6153826336167825,
   "p": 1.7600405623980147e-10,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": 0.11628779375622224,
    "F": 7.655544902141795,
    "p": 8.827988424505534e-10,
    "d1": 8,
    "d2": 595
   }
  },
  "q5_2": {
   "rho": 0.09643267814825882,
   "F": 6.398365225222262,
   "p": 4.4872943113501407e-10,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": 0.08519167376489777,
    "F": 5.7100702286799265,
    "p": 5.142876212240905e-07,
    "d1": 8,
    "d2": 595
   }
  },
  "q5_3": {
   "rho": 0.09116954559089514,
   "F": 6.074175331693372,
   "p": 1.8128036841201157e-09,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": 0.08941986460912542,
    "F": 5.9667943294800345,
    "p": 2.2298966053274677e-07,
    "d1": 8,
    "d2": 595
   }
  },
  "q5_4": {
   "rho": 0.12998776725983585,
   "F": 8.557456848917974,
   "p": 4.0321986709985374e-14,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": 0.1283628360764636,
    "F": 8.448415675588494,
    "p": 6.528579055767553e-11,
    "d1": 8,
    "d2": 595
   }
  },
  "q5_5": {
   "rho": 0.07815420506311485,
   "F": 5.288373682801644,
   "p": 5.2630590906045764e-08,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": 0.08461767415174702,
    "F": 5.675401388844929,
    "p": 5.756251759373301e-07,
    "d1": 8,
    "d2": 595
   }
  },
  "q5_6": {
   "rho": 0.09344888329519246,
   "F": 6.214112169822796,
   "p": 9.925568129984261e-10,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": 0.09199175784183604,
    "F": 6.124122072940682,
    "p": 1.334860586791112e-07,
    "d1": 8,
    "d2": 595
   }
  },
  "q5_7": {
   "rho": 0.1282353637502979,
   "F": 8.440585499449071,
   "p": 6.670735010340791e-14,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": 0.12624044256981348,
    "F": 8.30746778827374,
    "p": 1.0371701268554235e-10,
    "d1": 8,
    "d2": 595
   }
  },
  "q5_8": {
   "rho": 0.12356207341354727,
   "F": 8.131199323975551,
   "p": 2.531679125861959e-13,
   "k": 12,
   "N": 607,
   "adjusted": {
    "rho": 0.14651985652828278,
    "F": 9.682872095783571,
    "p": 1.1394509880993672e-12,
    "d1": 8,
    "d2": 595
   }
  }
 },
 "outliers": {
  "respondent_age": {
   "scale": "log",
   "count": 1,
   "rows": [
    265
   ]
  },
  "monthly_income": {
   "scale": "log",
   "count": 2,
   "rows": [
    328,
    432
   ]
  },
  "food_expenditure": {
   "scale": "log",
   "count": 0,
   "rows": []
  },
  "distance_to_clinic_km": {
   "scale": "log",
   "count": 4,
   "rows": [
    66,
    352,
    402,
    565
   ]
  }
 },
 "weights": {
  "invalid": 2,
  "neff": 548.2164710436157,
  "deff": 1.1035786627284072,
  "ratio": 2.7826499920848504
 },
 "missingShare": {
  "submission_id": 0.0,
  "enumerator": 0.0,
  "region": 0.0,
  "start_time": 0.0,
  "end_time": 0.0,
  "respondent_age": 0.0,
  "sex": 0.0,
  "household_size": 0.0,
  "monthly_income": 0.0,
  "food_expenditure": 0.24382207578253706,
  "distance_to_clinic_km": 0.0,
  "q5_1": 0.0,
  "q5_2": 0.0,
  "q5_3": 0.0,
  "q5_4": 0.0,
  "q5_5": 0.0,
  "q5_6": 0.0,
  "q5_7": 0.0,
  "q5_8": 0.0,
  "latitude": 0.0,
  "longitude": 0.0,
  "weight": 0.0,
  "notes": 0.9242174629324547,
  "survey_version": 0.0
 },
 "mostlyEmptyRows": 0,
 "constant": [
  "survey_version"
 ],
 "fSurvival": [
  [
   0.5,
   1,
   1,
   0.6081734479693928
  ],
  [
   1.0,
   3,
   10,
   0.4323372030216972
  ],
  [
   2.5,
   5,
   30,
   0.05244410472445014
  ],
  [
   3.2,
   11,
   595,
   0.00030463390091677066
  ],
  [
   0.1,
   20,
   200,
   0.9999998417635367
  ],
  [
   25.0,
   11,
   595,
   1.2737145693864229e-42
  ],
  [
   150.0,
   11,
   595,
   1.8293746309149886e-163
  ]
 ],
 "binomialTail": [
  [
   3,
   20,
   0.05,
   0.07548367378849626
  ],
  [
   1,
   10,
   0.3,
   0.9717524751
  ],
  [
   12,
   40,
   0.1,
   0.00038083426673634285
  ],
  [
   40,
   80,
   0.2,
   2.0682110254832577e-09
  ],
  [
   5,
   5,
   0.5,
   0.03125
  ],
  [
   0,
   10,
   0.2,
   1.0
  ],
  [
   7,
   600,
   0.002,
   0.000245159165605208
  ]
 ],
 "quantiles": {
  "values": [
   1.0,
   2.0,
   3.0,
   10.0,
   25.0,
   4.5,
   7.25
  ],
  "octile": 0.5416666666666666,
  "q25": 2.5,
  "q90": 16.000000000000007
 }
};
