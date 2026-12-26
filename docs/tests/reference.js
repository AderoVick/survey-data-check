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
   "straightRate": 0.0,
   "missingRate": 0.06343713956170703,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E02": {
   "n": 50,
   "medianMinutes": 39.625,
   "straightRate": 0.02,
   "missingRate": 0.06588235294117648,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E03": {
   "n": 50,
   "medianMinutes": 42.233333333333334,
   "straightRate": 0.02,
   "missingRate": 0.06823529411764706,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E04": {
   "n": 52,
   "medianMinutes": 37.09166666666667,
   "straightRate": 0.0,
   "missingRate": 0.06787330316742081,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E05": {
   "n": 50,
   "medianMinutes": 40.525,
   "straightRate": 0.04,
   "missingRate": 0.07647058823529412,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E06": {
   "n": 50,
   "medianMinutes": 37.916666666666664,
   "straightRate": 0.0,
   "missingRate": 0.07411764705882352,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E07": {
   "n": 50,
   "medianMinutes": 10.241666666666667,
   "straightRate": 0.88,
   "missingRate": 0.06,
   "sharedGpsRate": 0.68,
   "flags": [
    "fast",
    "straightlining",
    "gps"
   ]
  },
  "E08": {
   "n": 52,
   "medianMinutes": 36.733333333333334,
   "straightRate": 0.038461538461538464,
   "missingRate": 0.07692307692307693,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E09": {
   "n": 50,
   "medianMinutes": 36.40833333333333,
   "straightRate": 0.0,
   "missingRate": 0.06352941176470588,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E10": {
   "n": 51,
   "medianMinutes": 38.55,
   "straightRate": 0.0,
   "missingRate": 0.07381776239907728,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E11": {
   "n": 51,
   "medianMinutes": 41.95,
   "straightRate": 0.0,
   "missingRate": 0.06920415224913495,
   "sharedGpsRate": 0.0,
   "flags": []
  },
  "E12": {
   "n": 50,
   "medianMinutes": 37.83333333333333,
   "straightRate": 0.0,
   "missingRate": 0.06470588235294118,
   "sharedGpsRate": 0.0,
   "flags": []
  }
 },
 "icc": {
  "respondent_age": {
   "rho": -0.007567234911821846,
   "F": 0.6201066153825201,
   "p": 0.8124003872527343,
   "k": 12,
   "N": 607
  },
  "household_size": {
   "rho": -0.007670124023786603,
   "F": 0.6168879220221053,
   "p": 0.8151730822163876,
   "k": 12,
   "N": 604
  },
  "monthly_income": {
   "rho": -0.003313168136438055,
   "F": 0.8371026281967953,
   "p": 0.6028420295039626,
   "k": 12,
   "N": 592
  },
  "food_expenditure": {
   "rho": -0.010755336331532448,
   "F": 0.5932056676337225,
   "p": 0.8347884235407411,
   "k": 12,
   "N": 459
  },
  "distance_to_clinic_km": {
   "rho": 0.00029666303940376575,
   "F": 1.0148117022872225,
   "p": 0.4313954443487491,
   "k": 12,
   "N": 599
  },
  "q5_1": {
   "rho": 0.09992196521927253,
   "F": 6.6153826336167825,
   "p": 1.7600405623980147e-10,
   "k": 12,
   "N": 607
  },
  "q5_2": {
   "rho": 0.09643267814825882,
   "F": 6.398365225222262,
   "p": 4.4872943113501407e-10,
   "k": 12,
   "N": 607
  },
  "q5_3": {
   "rho": 0.09116954559089514,
   "F": 6.074175331693372,
   "p": 1.8128036841201157e-09,
   "k": 12,
   "N": 607
  },
  "q5_4": {
   "rho": 0.12998776725983585,
   "F": 8.557456848917974,
   "p": 4.0321986709985374e-14,
   "k": 12,
   "N": 607
  },
  "q5_5": {
   "rho": 0.07815420506311488,
   "F": 5.288373682801645,
   "p": 5.263059090604547e-08,
   "k": 12,
   "N": 607
  },
  "q5_6": {
   "rho": 0.09344888329519246,
   "F": 6.214112169822796,
   "p": 9.925568129984261e-10,
   "k": 12,
   "N": 607
  },
  "q5_7": {
   "rho": 0.1282353637502979,
   "F": 8.440585499449071,
   "p": 6.670735010340791e-14,
   "k": 12,
   "N": 607
  },
  "q5_8": {
   "rho": 0.12356207341354725,
   "F": 8.13119932397555,
   "p": 2.531679125861956e-13,
   "k": 12,
   "N": 607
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
