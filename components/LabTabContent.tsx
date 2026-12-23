'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Chart as ChartJS,
  LinearScale,
  LogarithmicScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  ChartOptions,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { submitData } from '@/lib/api';

// Chart.js 모듈 등록
ChartJS.register(
  LinearScale,
  LogarithmicScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
);

export type LabType = 'coin' | 'dice';

export interface LabTabContentProps {
  id: LabType;
  title: string; // '동전' | '주사위'
  predictionQuestion: string; // 예측 질문 문구
  unit?: string; // 기본 '%'
  defaultValue?: number; // 기본 예측값 (동전: 50, 주사위: 17)
  sentenceTemplate: string; // 문장 시작 틀
}

export interface HistoryPoint {
  x: number; // 누적 시행 횟수
  y: number; // 상대도수 (0~1)
  targetCount: number; // 성공(앞면 or 1의 눈) 횟수
}

interface ExperimentData {
  totalCount: number;
  counts: Record<string, number>;
  lastResult: string | number | null;
  historyPoints: HistoryPoint[];
}

interface ExplanationData {
  text: string;
  isSubmitted: boolean;
  submittedAt?: string;
}

const MAX_EXPERIMENT_COUNT = 10000;

const DEFAULT_COIN_COUNTS: Record<string, number> = { heads: 0, tails: 0 };
const DEFAULT_DICE_COUNTS: Record<string, number> = {
  '1': 0,
  '2': 0,
  '3': 0,
  '4': 0,
  '5': 0,
  '6': 0,
};

function readSavedPrediction(key: string): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isNaN(parsed) ? null : parsed;
  } catch {
    return null;
  }
}

function readSavedExperiment(key: string): ExperimentData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExperimentData;
    return typeof parsed?.totalCount === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

function readSavedExplanation(key: string): ExplanationData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as ExplanationData) : null;
  } catch {
    return null;
  }
}

export default function LabTabContent({
  id,
  title,
  predictionQuestion,
  unit = '%',
  defaultValue = id === 'coin' ? 50 : 17,
  sentenceTemplate,
}: LabTabContentProps) {
  const isCoin = id === 'coin';
  const targetName = isCoin ? '앞면' : '1의 눈';
  const theoreticalProb = isCoin ? 0.5 : 1 / 6; // 약 0.166667
  const theoreticalPercentStr = isCoin ? '50%' : '16.7%';
  const theoreticalValueStr = isCoin ? '0.500' : '0.167';
  const labCode = isCoin ? 'lab1-coin' : 'lab1-dice';

  const predictionStorageKey = `math_lab_prediction_${id}`;
  const experimentStorageKey = `math_lab_experiment_${id}`;
  const explanationStorageKey = `math_lab_explanation_${id}`;
  const completionStorageKey = `math_lab_${id}_completed`;

  // 1단계: 예측 상태 (규칙 8: localStorage에서 초기 복원)
  const [predictedValue, setPredictedValue] = useState<number>(() => {
    const saved = readSavedPrediction(predictionStorageKey);
    return saved !== null ? saved : defaultValue;
  });
  const [isConfirmed, setIsConfirmed] = useState<boolean>(
    () => readSavedPrediction(predictionStorageKey) !== null
  );

  // 2단계: 실험 상태
  const [totalCount, setTotalCount] = useState<number>(() => {
    const saved = readSavedExperiment(experimentStorageKey);
    return saved ? saved.totalCount : 0;
  });
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    const saved = readSavedExperiment(experimentStorageKey);
    if (saved?.counts) return saved.counts;
    return isCoin ? { ...DEFAULT_COIN_COUNTS } : { ...DEFAULT_DICE_COUNTS };
  });
  const [lastResult, setLastResult] = useState<string | number | null>(() => {
    const saved = readSavedExperiment(experimentStorageKey);
    return saved ? saved.lastResult : null;
  });
  const [isFlipping, setIsFlipping] = useState<boolean>(false);
  const [animationClass, setAnimationClass] = useState<string>('');
  const [historyPoints, setHistoryPoints] = useState<HistoryPoint[]>(() => {
    const saved = readSavedExperiment(experimentStorageKey);
    return Array.isArray(saved?.historyPoints) ? saved.historyPoints : [];
  });

  // 3단계: 결과 보기 상태
  const [isLogScale, setIsLogScale] = useState<boolean>(false);

  // 4단계: 설명 쓰기 상태
  const [explanationText, setExplanationText] = useState<string>(() => {
    const saved = readSavedExplanation(explanationStorageKey);
    return saved?.text ? saved.text : sentenceTemplate;
  });
  const [isSubmitted, setIsSubmitted] = useState<boolean>(() => {
    const saved = readSavedExplanation(explanationStorageKey);
    return Boolean(saved?.isSubmitted);
  });
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(() => {
    const saved = readSavedExplanation(explanationStorageKey);
    return saved?.isSubmitted ? saved.submittedAt || null : null;
  });
  const [showSaveToast, setShowSaveToast] = useState<boolean>(false);

  const animationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const singleFlipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 언마운트 시 진행 중인 애니메이션 타이머 정리
  useEffect(() => {
    return () => {
      if (animationTimerRef.current) {
        clearInterval(animationTimerRef.current);
      }
      if (singleFlipTimerRef.current) {
        clearTimeout(singleFlipTimerRef.current);
      }
    };
  }, []);

  // 실험 결과 저장 헬퍼
  const saveExperimentState = (
    newTotal: number,
    newCounts: Record<string, number>,
    result: string | number,
    newPoints: HistoryPoint[]
  ) => {
    setTotalCount(newTotal);
    setCounts(newCounts);
    setLastResult(result);
    setHistoryPoints(newPoints);

    const data: ExperimentData = {
      totalCount: newTotal,
      counts: newCounts,
      lastResult: result,
      historyPoints: newPoints,
    };

    try {
      localStorage.setItem(experimentStorageKey, JSON.stringify(data));
    } catch (e) {
      console.error('Failed to save experiment to localStorage:', e);
    }
  };

  // 슬라이더 및 숫자 입력 핸들러
  const handleValueChange = (val: number) => {
    if (isConfirmed) return;
    if (isNaN(val)) val = 0;
    const clamped = Math.min(100, Math.max(0, val));
    setPredictedValue(clamped);
  };

  // '예측 확정' 핸들러 (규칙 4)
  const handleConfirm = () => {
    if (isConfirmed) return;
    setIsConfirmed(true);
    try {
      localStorage.setItem(predictionStorageKey, String(predictedValue));
    } catch (e) {
      console.error('Failed to save prediction to localStorage:', e);
    }
  };

  // '처음부터 다시' 핸들러: 확인창 포함, 해당 탭의 예측, 결과, 설명, 완료 상태 삭제
  const handleResetAll = () => {
    const isOk = window.confirm(
      `⚠️ 정말 ${title} 실험을 처음부터 다시 시작하시겠습니까?\n지금까지 확정한 예측값과 모든 실험 결과, 작성한 설명이 삭제됩니다.`
    );
    if (!isOk) return;

    if (animationTimerRef.current) {
      clearInterval(animationTimerRef.current);
      animationTimerRef.current = null;
    }
    if (singleFlipTimerRef.current) {
      clearTimeout(singleFlipTimerRef.current);
      singleFlipTimerRef.current = null;
    }

    setIsConfirmed(false);
    setPredictedValue(defaultValue);
    setTotalCount(0);
    setCounts(isCoin ? { heads: 0, tails: 0 } : { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 });
    setLastResult(null);
    setHistoryPoints([]);
    setIsFlipping(false);
    setAnimationClass('');
    setExplanationText(sentenceTemplate);
    setIsSubmitted(false);
    setSubmittedAt(null);

    try {
      localStorage.removeItem(predictionStorageKey);
      localStorage.removeItem(experimentStorageKey);
      localStorage.removeItem(explanationStorageKey);
      localStorage.removeItem(completionStorageKey);
    } catch (e) {
      console.error('Failed to clear experiment localStorage:', e);
    }
  };

  // 단일 무작위 시행 생성 (동전 1/2, 주사위 1/6)
  const getRandomOutcome = (): string | number => {
    if (isCoin) {
      return Math.random() < 0.5 ? '앞면' : '뒷면';
    } else {
      // 1 ~ 6 균등 확률 (각 1/6)
      return Math.floor(Math.random() * 6) + 1;
    }
  };

  // 던지기 실행 핸들러
  const handleRoll = (count: number) => {
    if (!isConfirmed || isFlipping) return;
    if (totalCount >= MAX_EXPERIMENT_COUNT) return;

    const actualCount = Math.min(count, MAX_EXPERIMENT_COUNT - totalCount);
    if (actualCount <= 0) return;

    // 1번 던지기: 0.7초 회전 애니메이션 후 1개 점 추가
    if (actualCount === 1) {
      setIsFlipping(true);
      setAnimationClass(isCoin ? 'animate-coin-flip' : 'animate-dice-roll');

      singleFlipTimerRef.current = setTimeout(() => {
        singleFlipTimerRef.current = null;
        const result = getRandomOutcome();
        const newTotal = totalCount + 1;
        const newCounts = { ...counts };

        if (isCoin) {
          const key = result === '앞면' ? 'heads' : 'tails';
          newCounts[key] = (newCounts[key] || 0) + 1;
        } else {
          const key = String(result);
          newCounts[key] = (newCounts[key] || 0) + 1;
        }

        const targetCount = isCoin ? (newCounts.heads || 0) : (newCounts['1'] || 0);
        const newPoints: HistoryPoint[] = [
          ...historyPoints,
          {
            x: newTotal,
            y: Number((targetCount / newTotal).toFixed(4)),
            targetCount,
          },
        ];

        saveExperimentState(newTotal, newCounts, result, newPoints);
        setIsFlipping(false);
        setAnimationClass('');
      }, 700);
      return;
    }

    // 10번 던지기: 고속 연속 애니메이션 후 1개 점 추가
    if (actualCount === 10) {
      setIsFlipping(true);
      setAnimationClass(isCoin ? 'animate-coin-flip-fast' : 'animate-dice-roll-fast');

      let currentStep = 0;
      let curTotal = totalCount;
      const curCounts = { ...counts };

      animationTimerRef.current = setInterval(() => {
        currentStep++;
        const result = getRandomOutcome();
        curTotal += 1;

        if (isCoin) {
          const key = result === '앞면' ? 'heads' : 'tails';
          curCounts[key] = (curCounts[key] || 0) + 1;
        } else {
          const key = String(result);
          curCounts[key] = (curCounts[key] || 0) + 1;
        }

        setTotalCount(curTotal);
        setCounts({ ...curCounts });
        setLastResult(result);

        if (currentStep >= 10 || curTotal >= MAX_EXPERIMENT_COUNT) {
          if (animationTimerRef.current) {
            clearInterval(animationTimerRef.current);
            animationTimerRef.current = null;
          }
          const targetCount = isCoin ? (curCounts.heads || 0) : (curCounts['1'] || 0);
          const newPoints: HistoryPoint[] = [
            ...historyPoints,
            {
              x: curTotal,
              y: Number((targetCount / curTotal).toFixed(4)),
              targetCount,
            },
          ];
          saveExperimentState(curTotal, curCounts, result, newPoints);
          setIsFlipping(false);
          setAnimationClass('');
        }
      }, 120);
      return;
    }

    // 1000번 던지기: 100번 단위로 점 10개 순차 추가
    if (actualCount === 1000) {
      const step = 100;
      const stepsCount = 10;
      let curTotal = totalCount;
      const curCounts = { ...counts };
      const newPoints = [...historyPoints];
      let lastOutcome: string | number = isCoin ? '앞면' : 1;

      for (let s = 0; s < stepsCount; s++) {
        for (let i = 0; i < step; i++) {
          const res = getRandomOutcome();
          if (isCoin) {
            const key = res === '앞면' ? 'heads' : 'tails';
            curCounts[key] = (curCounts[key] || 0) + 1;
          } else {
            const key = String(res);
            curCounts[key] = (curCounts[key] || 0) + 1;
          }
          if (s === stepsCount - 1 && i === step - 1) {
            lastOutcome = res;
          }
        }
        curTotal += step;
        const targetCount = isCoin ? (curCounts.heads || 0) : (curCounts['1'] || 0);
        newPoints.push({
          x: curTotal,
          y: Number((targetCount / curTotal).toFixed(4)),
          targetCount,
        });
      }

      saveExperimentState(curTotal, curCounts, lastOutcome, newPoints);
      return;
    }

    // 100번 던지기: 100번 즉시 계산 후 1개 점 추가
    const curCounts = { ...counts };
    let lastOutcome: string | number = isCoin ? '앞면' : 1;

    for (let i = 0; i < actualCount; i++) {
      const res = getRandomOutcome();
      if (isCoin) {
        const key = res === '앞면' ? 'heads' : 'tails';
        curCounts[key] = (curCounts[key] || 0) + 1;
      } else {
        const key = String(res);
        curCounts[key] = (curCounts[key] || 0) + 1;
      }
      if (i === actualCount - 1) {
        lastOutcome = res;
      }
    }

    const newTotal = totalCount + actualCount;
    const targetCount = isCoin ? (curCounts.heads || 0) : (curCounts['1'] || 0);
    const newPoints = [
      ...historyPoints,
      {
        x: newTotal,
        y: Number((targetCount / newTotal).toFixed(4)),
        targetCount,
      },
    ];

    saveExperimentState(newTotal, curCounts, lastOutcome, newPoints);
  };

  // 타겟(앞면 or 1의 눈) 통계치 계산
  const targetCount = isCoin ? (counts.heads || 0) : (counts['1'] || 0);
  const relativeFrequency = totalCount > 0 ? targetCount / totalCount : 0;
  const targetPercentage =
    totalCount > 0 ? (relativeFrequency * 100).toFixed(1) : '0.0';
  const isMaxReached = totalCount >= MAX_EXPERIMENT_COUNT;

  // 4단계 제출 조건 검증 (1000번 이상 & 20자 이상)
  const trimmedText = explanationText.trim();
  const textLength = trimmedText.length;
  const isCountConditionMet = totalCount >= 1000;
  const isLengthConditionMet = textLength >= 20;
  const canSubmit = isCountConditionMet && isLengthConditionMet && !isSubmitting;

  // 4단계 제출 핸들러
  const handleExplanationSubmit = async () => {
    if (!canSubmit) return;

    setIsSubmitting(true);
    const now = new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    try {
      // 1. 실험 데이터 제출 (규칙 7 및 명세에 맞는 payload)
      let expRes;
      if (isCoin) {
        expRes = await submitData('experiment', {
          lab: labCode,
          prediction: predictedValue,
          trials: totalCount,
          counts: {
            heads: counts.heads || 0,
            tails: counts.tails || 0,
          },
          relativeFrequency: Number(relativeFrequency.toFixed(4)),
        });
      } else {
        expRes = await submitData('experiment', {
          lab: labCode,
          prediction: predictedValue,
          trials: totalCount,
          counts: {
            '1': counts['1'] || 0,
            '2': counts['2'] || 0,
            '3': counts['3'] || 0,
            '4': counts['4'] || 0,
            '5': counts['5'] || 0,
            '6': counts['6'] || 0,
          },
          relativeFrequency: Number(relativeFrequency.toFixed(4)),
        });
      }

      // 2. 설명 내용 제출 (규칙 7)
      const explRes = await submitData('explanation', {
        lab: labCode,
        lesson: 1,
        text: trimmedText,
      });

      // 3. 로컬 상태 및 localStorage 저장 (규칙 8: 작성 내용 유실 방지)
      setIsSubmitted(true);
      setSubmittedAt(now);

      const explanationData: ExplanationData = {
        text: trimmedText,
        isSubmitted: true,
        submittedAt: now,
      };
      localStorage.setItem(explanationStorageKey, JSON.stringify(explanationData));
      localStorage.setItem(completionStorageKey, 'true');

      if (expRes.ok && explRes.ok) {
        // 성공 알림: 화면 아래쪽에 "저장되었어요" 2초간 표시
        setShowSaveToast(true);
        setTimeout(() => {
          setShowSaveToast(false);
        }, 2000);
      }
      // 실패 시에는 submitData 내부에서 pendingQueue에 저장되고 우측 하단 공통 배지가 표시됨
    } catch (e) {
      console.error('Failed to submit explanation:', e);
    } finally {
      setIsSubmitting(false);
    }
  };

  // 꺾은선 그래프 데이터 및 옵션
  const maxXValue = Math.max(10, totalCount);
  const minXValue = 1;

  const chartData = {
    datasets: [
      {
        label: `실제 ${targetName} 상대도수`,
        data: historyPoints.map((p) => ({ x: p.x, y: p.y })),
        borderColor: '#2563eb',
        backgroundColor: '#2563eb',
        borderWidth: 2.5,
        pointRadius: historyPoints.length > 50 ? 2 : 4,
        pointHoverRadius: 6,
        tension: 0.1,
      },
      {
        label: `이론값 (${theoreticalValueStr} · ${theoreticalPercentStr})`,
        data: [
          { x: minXValue, y: theoreticalProb },
          { x: maxXValue, y: theoreticalProb },
        ],
        borderColor: '#10b981',
        borderWidth: 2,
        borderDash: [6, 6],
        pointRadius: 0,
        fill: false,
      },
      {
        label: `내 예측값 (${(predictedValue / 100).toFixed(3)} · ${predictedValue}%)`,
        data: [
          { x: minXValue, y: predictedValue / 100 },
          { x: maxXValue, y: predictedValue / 100 },
        ],
        borderColor: '#f97316',
        borderWidth: 2,
        borderDash: [4, 4],
        pointRadius: 0,
        fill: false,
      },
    ],
  };

  const chartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: {
      duration: 300,
    },
    scales: {
      x: {
        type: isLogScale ? 'logarithmic' : 'linear',
        min: minXValue,
        max: maxXValue,
        title: {
          display: true,
          text: isLogScale ? '누적 시행 횟수 (로그 눈금)' : '누적 시행 횟수 (회)',
          font: { size: 14, weight: 'bold' },
        },
        ticks: {
          callback: function (val) {
            const num = Number(val);
            if (isLogScale) {
              if ([1, 10, 100, 1000, 10000].includes(num)) {
                return num.toLocaleString() + '회';
              }
              return '';
            }
            return num.toLocaleString();
          },
        },
        grid: {
          color: '#e2e8f0',
        },
      },
      y: {
        min: 0,
        max: 1,
        title: {
          display: true,
          text: `${targetName} 상대도수 (0 ~ 1)`,
          font: { size: 14, weight: 'bold' },
        },
        ticks: {
          stepSize: 0.1,
          callback: function (val) {
            return Number(val).toFixed(1);
          },
        },
        grid: {
          color: '#e2e8f0',
        },
      },
    },
    plugins: {
      legend: {
        position: 'top',
        labels: {
          font: { size: 13, weight: 'bold' },
          usePointStyle: true,
          boxWidth: 10,
        },
      },
      tooltip: {
        callbacks: {
          label: function (context) {
            const pt = context.raw as { x: number; y: number };
            const pct = (pt.y * 100).toFixed(1);
            return `${context.dataset.label}: ${pt.y.toFixed(3)} (${pct}%) [${pt.x.toLocaleString()}회차]`;
          },
        },
      },
    },
  };

  return (
    <div className="space-y-6">
      {/* ──────────────────────────────────────────
          ① 예측하기 카드
      ────────────────────────────────────────── */}
      <section className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-blue-600 shadow-md transition-all">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-4">
            <span className="w-12 h-12 flex items-center justify-center bg-blue-600 text-white font-extrabold text-2xl rounded-2xl shadow-xs shrink-0">
              1
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                  예측하기
                </h3>
                {isConfirmed && (
                  <span className="px-3 py-1 bg-green-100 text-green-700 text-sm font-bold rounded-full">
                    ✓ 예측 확정됨
                  </span>
                )}
              </div>
              <p className="text-base sm:text-lg text-gray-500 mt-0.5">
                실험을 시작하기 전 나의 생각을 수학적으로 예측해 보세요.
              </p>
            </div>
          </div>

          {isConfirmed && (
            <button
              type="button"
              onClick={handleResetAll}
              aria-label={`${title} 실험 처음부터 다시 하기`}
              className="min-h-[48px] text-sm sm:text-base font-bold text-gray-500 hover:text-red-600 px-3.5 py-2 rounded-xl border border-slate-200 hover:border-red-300 hover:bg-red-50/50 transition-all cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
            >
              🔄 처음부터 다시
            </button>
          )}
        </div>

        <div className="bg-blue-50/70 border border-blue-100 rounded-2xl p-5 sm:p-6 mb-6">
          <p className="text-xl sm:text-2xl font-bold text-gray-900 leading-snug">
            ❓ {predictionQuestion}
          </p>
        </div>

        {isConfirmed ? (
          <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-2xl p-6 sm:p-8 text-white shadow-md flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="space-y-1 text-center sm:text-left">
              <p className="text-blue-100 text-base sm:text-lg font-medium">
                확정된 {title} 실험 예측값
              </p>
              <p className="text-3xl sm:text-5xl font-black tracking-tight">
                내 예측: <span className="text-orange-300">{predictedValue}{unit}</span>
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-xs px-5 py-3 rounded-xl border border-white/20 text-sm sm:text-base font-semibold text-blue-50 flex items-center gap-2">
              <span>🔒</span>
              <span>확정 완료 (값 고정됨)</span>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <label
                  htmlFor={`${id}-prediction-input`}
                  className="text-lg sm:text-xl font-bold text-gray-800"
                >
                  예측값 설정 (0{unit} ~ 100{unit})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={`${id}-prediction-input`}
                    type="number"
                    aria-label={`${title} 예측 비율 숫자 입력 (0에서 100퍼센트)`}
                    min={0}
                    max={100}
                    value={predictedValue}
                    onChange={(e) => handleValueChange(Number(e.target.value))}
                    className="w-24 sm:w-28 min-h-[48px] px-3 py-2 text-xl sm:text-2xl font-bold text-center bg-white border-2 border-blue-500 rounded-xl text-blue-700 focus:outline-hidden focus:ring-4 focus:ring-blue-200"
                  />
                  <span className="text-2xl font-bold text-gray-800">{unit}</span>
                </div>
              </div>

              <div className="space-y-2">
                <input
                  type="range"
                  aria-label={`${title} 예측 비율 슬라이더 (0에서 100퍼센트)`}
                  min={0}
                  max={100}
                  value={predictedValue}
                  onChange={(e) => handleValueChange(Number(e.target.value))}
                  className="w-full h-3 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600 focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
                />
                <div className="flex justify-between text-sm sm:text-base font-bold text-gray-400 px-1">
                  <span>0{unit} (전혀 안 나옴)</span>
                  <span className="text-blue-600 font-extrabold">
                    {defaultValue}{unit} ({isCoin ? '절반' : '약 1/6'})
                  </span>
                  <span>100{unit} (항상 나옴)</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
              <p className="text-sm sm:text-base text-gray-500">
                ⚠️ <strong className="text-gray-700">&lsquo;예측 확정&rsquo;</strong>을 누르면 값을 바꿀 수 없으며, 2단계 실험이 활성화됩니다.
              </p>
              <button
                type="button"
                onClick={handleConfirm}
                aria-label={`${title} 예측 확정하기`}
                className="w-full sm:w-auto min-w-[180px] min-h-[48px] h-14 px-8 bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-lg sm:text-xl rounded-2xl transition-all shadow-md active:scale-[0.99] cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-orange-300"
              >
                예측 확정하기
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ──────────────────────────────────────────
          ② 실험하기 카드
      ────────────────────────────────────────── */}
      <section
        className={`bg-white rounded-3xl p-6 sm:p-8 border-2 transition-all ${
          isConfirmed
            ? 'border-blue-500 shadow-md'
            : 'border-slate-200 opacity-60 shadow-xs'
        }`}
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <span
              className={`w-12 h-12 flex items-center justify-center font-extrabold text-2xl rounded-2xl shrink-0 ${
                isConfirmed
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-200 text-slate-500'
              }`}
            >
              2
            </span>
            <div>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                실험하기
              </h3>
              <p className="text-base sm:text-lg text-gray-500 mt-0.5">
                {title}를 던져 {targetName}이 나오는 횟수와 비율을 확인합니다. (확률: {isCoin ? '1/2' : '1/6'})
              </p>
            </div>
          </div>
        </div>

        {!isConfirmed ? (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-lg font-bold text-gray-500 flex items-center justify-center gap-2">
            <span>🔒</span>
            <span>예측을 먼저 확정하세요</span>
          </div>
        ) : (
          <div className="space-y-8">
            {/* 시각화 & 실시간 결과 디스플레이 */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center bg-gradient-to-b from-blue-50/60 to-slate-50 p-6 sm:p-8 rounded-3xl border border-blue-100">
              {/* 좌측: 동전/주사위 그래픽 (4컬럼) */}
              <div className="md:col-span-4 flex flex-col items-center justify-center text-center">
                <div className="relative w-32 h-32 flex items-center justify-center">
                  {isCoin ? (
                    /* 동전 그래픽 */
                    <div
                      className={`w-28 h-28 rounded-full border-4 flex flex-col items-center justify-center shadow-lg transition-transform ${animationClass} ${
                        lastResult === '앞면'
                          ? 'bg-amber-400 border-amber-500 text-amber-950 shadow-amber-300/50'
                          : lastResult === '뒷면'
                          ? 'bg-slate-200 border-slate-300 text-slate-800 shadow-slate-300/50'
                          : 'bg-amber-100 border-amber-300 text-amber-800'
                      }`}
                    >
                      <span className="text-3xl font-black">
                        {isFlipping ? '?' : lastResult ? lastResult : '동전'}
                      </span>
                      {!isFlipping && lastResult && (
                        <span className="text-xs font-bold text-black/60 mt-0.5">
                          {lastResult === '앞면' ? '100' : '벼 이삭'}
                        </span>
                      )}
                    </div>
                  ) : (
                    /* 주사위 그래픽 */
                    <div
                      className={`w-28 h-28 bg-white border-4 rounded-3xl flex flex-col items-center justify-center shadow-lg transition-transform ${animationClass} ${
                        lastResult === 1
                          ? 'border-red-500 text-red-600 shadow-red-200'
                          : 'border-slate-800 text-slate-900 shadow-slate-300'
                      }`}
                    >
                      {isFlipping ? (
                        <span className="text-4xl font-black text-blue-600">🎲</span>
                      ) : lastResult ? (
                        <div className="flex flex-col items-center justify-center">
                          <span className="text-5xl font-black leading-none">
                            {lastResult}
                          </span>
                          <span className="text-xs font-bold text-gray-500 mt-1">
                            {lastResult === 1 ? '🎯 1의 눈' : '주사위'}
                          </span>
                        </div>
                      ) : (
                        <span className="text-4xl font-black text-gray-400">🎲</span>
                      )}
                    </div>
                  )}
                </div>

                <p className="mt-3 text-base sm:text-lg font-bold text-gray-700">
                  {isFlipping ? (
                    <span className="text-blue-600 animate-pulse">{title}를 던지는 중...</span>
                  ) : lastResult !== null ? (
                    <span>
                      방금 결과: <strong className="text-blue-700">{isCoin ? lastResult : `${lastResult}의 눈`}</strong>
                    </span>
                  ) : (
                    <span className="text-gray-400">던지기 버튼을 눌러보세요!</span>
                  )}
                </p>
              </div>

              {/* 우측: 누적 통계 카드들 (8컬럼) */}
              <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-sm sm:text-base font-bold text-gray-500">
                    지금까지 던진 횟수
                  </span>
                  <div className="mt-2">
                    <span className="text-3xl sm:text-4xl font-extrabold text-gray-900">
                      {totalCount.toLocaleString()}
                    </span>
                    <span className="text-base text-gray-500 font-bold ml-1">회</span>
                  </div>
                  <span className="text-xs text-gray-400 mt-1">최대 10,000회</span>
                </div>

                <div className="bg-white p-5 rounded-2xl border-2 border-blue-500 shadow-xs flex flex-col justify-between">
                  <span className="text-sm sm:text-base font-bold text-blue-700">
                    {targetName} 나온 횟수
                  </span>
                  <div className="mt-2">
                    <span className="text-3xl sm:text-4xl font-extrabold text-blue-600">
                      {targetCount.toLocaleString()}
                    </span>
                    <span className="text-base text-blue-600 font-bold ml-1">회</span>
                  </div>
                  <span className="text-xs text-gray-500 mt-1">
                    {isCoin
                      ? `뒷면 ${(counts.tails || 0).toLocaleString()}회`
                      : `다른 눈 ${(totalCount - targetCount).toLocaleString()}회`}
                  </span>
                </div>

                <div className="col-span-2 sm:col-span-1 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-sm sm:text-base font-bold text-gray-500">
                    {targetName} 비율 (상대도수)
                  </span>
                  <div className="mt-2">
                    <span className="text-3xl sm:text-4xl font-extrabold text-orange-500">
                      {targetPercentage}
                    </span>
                    <span className="text-base text-orange-500 font-bold ml-1">%</span>
                  </div>
                  <span className="text-xs text-gray-400 mt-1">이론값: {theoreticalPercentStr}</span>
                </div>
              </div>
            </div>

            {isMaxReached && (
              <div className="bg-orange-50 border-2 border-orange-200 rounded-2xl p-4 text-center text-lg font-bold text-orange-800">
                🎉 최대 횟수(10,000번)에 도달했어요! 아래 3단계 결과 보기에서 이론적 확률과 비교해 보세요.
              </div>
            )}

            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
                <button
                  type="button"
                  onClick={() => handleRoll(1)}
                  disabled={isFlipping || isMaxReached}
                  aria-label={`${title} 1번 던지기`}
                  className="min-h-[48px] h-14 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-extrabold text-lg sm:text-xl rounded-2xl transition-all shadow-md active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:shadow-none focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
                >
                  1번 던지기
                </button>

                <button
                  type="button"
                  onClick={() => handleRoll(10)}
                  disabled={isFlipping || isMaxReached || totalCount + 10 > MAX_EXPERIMENT_COUNT}
                  aria-label={`${title} 10번 던지기`}
                  className="min-h-[48px] h-14 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-extrabold text-lg sm:text-xl rounded-2xl transition-all shadow-md active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:shadow-none focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
                >
                  10번 던지기
                </button>

                <button
                  type="button"
                  onClick={() => handleRoll(100)}
                  disabled={isFlipping || isMaxReached || totalCount + 100 > MAX_EXPERIMENT_COUNT}
                  aria-label={`${title} 100번 던지기`}
                  className="min-h-[48px] h-14 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-extrabold text-lg sm:text-xl rounded-2xl transition-all shadow-md active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:shadow-none focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
                >
                  100번 던지기
                </button>

                <button
                  type="button"
                  onClick={() => handleRoll(1000)}
                  disabled={isFlipping || isMaxReached || totalCount + 1000 > MAX_EXPERIMENT_COUNT}
                  aria-label={`${title} 1000번 던지기`}
                  className="min-h-[48px] h-14 bg-blue-800 hover:bg-blue-900 disabled:bg-slate-200 disabled:text-slate-400 text-white font-extrabold text-lg sm:text-xl rounded-2xl transition-all shadow-md active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:shadow-none focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
                >
                  1000번 던지기
                </button>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-sm sm:text-base text-gray-500 px-1 pt-1">
                <span>• 1번, 10번은 {title} 굴리기 애니메이션을 보여줍니다. (100번 이상은 즉시 반영)</span>
                <span>• 1000번 던지기는 100번 단위로 점 10개가 그래프에 순차 반영됩니다.</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ──────────────────────────────────────────
          ③ 결과 보기 카드
      ────────────────────────────────────────── */}
      <section
        className={`bg-white rounded-3xl p-6 sm:p-8 border-2 transition-all ${
          totalCount > 0
            ? 'border-blue-600 shadow-md'
            : 'border-slate-200 opacity-60 shadow-xs'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-4">
            <span
              className={`w-12 h-12 flex items-center justify-center font-extrabold text-2xl rounded-2xl shrink-0 ${
                totalCount > 0
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-200 text-slate-500'
              }`}
            >
              3
            </span>
            <div>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                결과 보기
              </h3>
              <p className="text-base sm:text-lg text-gray-500 mt-0.5">
                표와 꺾은선 그래프로 상대도수의 변화를 관찰합니다.
              </p>
            </div>
          </div>

          {totalCount > 0 && (
            <label className="inline-flex items-center gap-3 min-h-[48px] bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-2xl cursor-pointer hover:bg-slate-100 transition-colors select-none self-start sm:self-auto">
              <input
                type="checkbox"
                aria-label="시행 횟수를 로그 눈금으로 보기"
                checked={isLogScale}
                onChange={(e) => setIsLogScale(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden peer-focus-visible:ring-4 peer-focus-visible:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 relative"></div>
              <span className="text-base font-bold text-gray-700">
                시행 횟수를 로그 눈금으로 보기
              </span>
            </label>
          )}
        </div>

        {totalCount === 0 ? (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-lg font-bold text-gray-500 flex items-center justify-center gap-2">
            <span>🔒</span>
            <span>{isConfirmed ? '2단계에서 실험을 먼저 진행해 주세요' : '1단계 예측을 먼저 확정하세요'}</span>
          </div>
        ) : (
          <div className="space-y-6">
            {/* 100번 이상 던졌을 때 자동 비교 문장 배너 */}
            {totalCount >= 100 && (
              <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-orange-50 border-2 border-blue-200 rounded-2xl p-5 sm:p-6 text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
                <div className="flex items-center gap-3">
                  <span className="text-3xl">🔍</span>
                  <div>
                    <span className="text-xs sm:text-sm font-extrabold text-blue-700 uppercase tracking-wide">
                      100회 이상 도달 • 확률 비교 분석
                    </span>
                    <p className="text-xl sm:text-2xl font-black text-gray-900 mt-0.5">
                      내 예측 <span className="text-orange-600">{predictedValue}%</span> · 실험 결과 <span className="text-blue-600">{targetPercentage}%</span> · 이론값 <span className="text-emerald-600">{theoreticalPercentStr}</span>
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-sm font-semibold text-gray-600 bg-white/80 px-4 py-2 rounded-xl border border-slate-200">
                  {Math.abs(Number(targetPercentage) - (isCoin ? 50 : 16.7)) <= 2
                    ? `🎯 이론값(${theoreticalPercentStr})에 매우 근접했습니다!`
                    : `📈 횟수가 늘어날수록 ${theoreticalPercentStr}에 가까워집니다.`}
                </div>
              </div>
            )}

            {/* 표 영역 1: 타겟(앞면 or 1의 눈) 누적 집계표 */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 font-bold text-gray-700 text-lg flex items-center justify-between">
                <span>📋 {targetName} 누적 집계표</span>
                <span className="text-sm font-normal text-gray-500">
                  (소수 셋째 자리까지 표시)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-center border-collapse">
                  <thead>
                    <tr className="bg-slate-100/70 border-b border-slate-200 text-gray-700 text-base font-extrabold">
                      <th className="py-3.5 px-4">누적 시행 횟수 (n)</th>
                      <th className="py-3.5 px-4">{targetName} 나온 횟수 (도수)</th>
                      <th className="py-3.5 px-4">{isCoin ? '뒷면 나온 횟수' : '다른 눈 나온 횟수'}</th>
                      <th className="py-3.5 px-4 text-blue-700">{targetName} 상대도수</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-lg font-bold text-gray-800">
                    <tr className="bg-blue-50/30 hover:bg-blue-50/60 transition-colors">
                      <td className="py-4 px-4 font-extrabold text-gray-900">
                        {totalCount.toLocaleString()}회
                      </td>
                      <td className="py-4 px-4 text-blue-600">
                        {targetCount.toLocaleString()}회
                      </td>
                      <td className="py-4 px-4 text-slate-600">
                        {(totalCount - targetCount).toLocaleString()}회
                      </td>
                      <td className="py-4 px-4">
                        <span className="text-xl font-black text-blue-700">
                          {relativeFrequency.toFixed(3)}
                        </span>{' '}
                        <span className="text-base font-semibold text-gray-500">
                          ({targetPercentage}%)
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 표 영역 2 (주사위 전용): 1~6 눈 각각의 도수와 상대도수 표 */}
            {!isCoin && (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 font-bold text-gray-700 text-lg flex items-center justify-between">
                  <span>🎲 주사위 1~6 눈 각각의 도수 및 상대도수 표</span>
                  <span className="text-sm font-semibold text-blue-600">
                    이론상 각 눈의 확률: 1/6 (약 0.167 · 16.7%)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-center border-collapse">
                    <thead>
                      <tr className="bg-slate-100/70 border-b border-slate-200 text-gray-700 text-base font-extrabold">
                        {['1의 눈', '2의 눈', '3의 눈', '4의 눈', '5의 눈', '6의 눈'].map((label, idx) => (
                          <th
                            key={idx}
                            className={`py-3 px-3 ${idx === 0 ? 'bg-blue-100/70 text-blue-900 font-black' : ''}`}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-base font-bold text-gray-800">
                      {/* 나온 횟수(도수) 행 */}
                      <tr className="bg-white">
                        {[1, 2, 3, 4, 5, 6].map((num) => {
                          const c = counts[String(num)] || 0;
                          return (
                            <td
                              key={num}
                              className={`py-3.5 px-3 ${num === 1 ? 'bg-blue-50/50 text-blue-700 font-extrabold text-lg' : ''}`}
                            >
                              {c.toLocaleString()}회
                            </td>
                          );
                        })}
                      </tr>
                      {/* 상대도수 행 */}
                      <tr className="bg-slate-50/50">
                        {[1, 2, 3, 4, 5, 6].map((num) => {
                          const c = counts[String(num)] || 0;
                          const rel = totalCount > 0 ? c / totalCount : 0;
                          const pct = (rel * 100).toFixed(1);
                          return (
                            <td
                              key={num}
                              className={`py-3.5 px-3 ${num === 1 ? 'bg-blue-100/40 text-blue-800 font-black' : 'text-gray-600'}`}
                            >
                              <div>{rel.toFixed(3)}</div>
                              <div className="text-xs text-gray-400">({pct}%)</div>
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 꺾은선 그래프 영역 */}
            <div className="bg-white p-5 sm:p-6 border border-slate-200 rounded-2xl shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-lg font-bold text-gray-800">
                  📈 {targetName} 상대도수의 변화 꺾은선 그래프
                </h4>
                <p className="text-sm font-medium text-gray-500">
                  {isLogScale
                    ? '🔍 로그 눈금 적용: 초반 1회~10회 구간이 넓게 표시됩니다.'
                    : '📏 선형 눈금 적용: 전체 횟수 비례로 표시됩니다.'}
                </p>
              </div>

              <div className="w-full h-80 sm:h-96 relative">
                <Line data={chartData} options={chartOptions} />
              </div>

              <div className="bg-slate-50 rounded-xl p-3.5 text-sm sm:text-base text-gray-600 border border-slate-200 flex items-start gap-2">
                <span className="text-blue-600 font-bold">💡</span>
                <p>
                  시행 횟수가 많아질수록 파란색 실험선이 초록색 이론값 점선({theoreticalValueStr})에 점점 가까워지는 <strong>&lsquo;큰 수의 법칙&rsquo;</strong>을 확인해 보세요.
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ──────────────────────────────────────────
          ④ 설명 쓰기 카드
      ────────────────────────────────────────── */}
      <section
        className={`bg-white rounded-3xl p-6 sm:p-8 border-2 transition-all ${
          totalCount > 0
            ? 'border-blue-600 shadow-md'
            : 'border-slate-200 opacity-60 shadow-xs'
        }`}
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <span
              className={`w-12 h-12 flex items-center justify-center font-extrabold text-2xl rounded-2xl shrink-0 ${
                totalCount > 0
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-200 text-slate-500'
              }`}
            >
              4
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                  설명 쓰기
                </h3>
                {isSubmitted && (
                  <span className="px-3 py-1 bg-green-100 text-green-700 text-sm font-bold rounded-full flex items-center gap-1">
                    <span>✓</span>
                    <span>제출 완료</span>
                  </span>
                )}
              </div>
              <p className="text-base sm:text-lg text-gray-500 mt-0.5">
                실험 결과와 그래프를 관찰하고 확률의 규칙성을 문장으로 정리해 봅니다.
              </p>
            </div>
          </div>
        </div>

        {totalCount === 0 ? (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-lg font-bold text-gray-500 flex items-center justify-center gap-2">
            <span>🔒</span>
            <span>2단계에서 실험을 먼저 진행해 주세요</span>
          </div>
        ) : (
          <div className="space-y-6">
            {isSubmitted && (
              <div className="bg-green-50 border-2 border-green-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-green-500 text-white flex items-center justify-center text-xl font-bold shrink-0">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-lg font-bold text-green-900">
                      {title} 탐구 설명을 성공적으로 제출했어요!
                    </h4>
                    <p className="text-sm font-medium text-green-700">
                      {submittedAt ? `제출 시간: ${submittedAt} • ` : ''}
                      다시 제출하면 이전 제출 내용이 덮어씌워집니다.
                    </p>
                  </div>
                </div>
                <span className="px-3.5 py-1.5 bg-green-600 text-white text-sm font-bold rounded-xl shrink-0">
                  메뉴에 &lsquo;{title} 완료&rsquo; 등록됨
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div
                className={`p-4 rounded-2xl border flex items-center justify-between transition-all ${
                  isCountConditionMet
                    ? 'bg-blue-50/70 border-blue-200 text-blue-900'
                    : 'bg-slate-50 border-slate-200 text-gray-500'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">
                    {isCountConditionMet ? '✅' : '⏳'}
                  </span>
                  <span className="font-bold text-base">
                    조건 1: 1,000번 이상 실험
                  </span>
                </div>
                <span className="font-extrabold text-sm sm:text-base">
                  현재 {totalCount.toLocaleString()} / 1,000회
                </span>
              </div>

              <div
                className={`p-4 rounded-2xl border flex items-center justify-between transition-all ${
                  isLengthConditionMet
                    ? 'bg-blue-50/70 border-blue-200 text-blue-900'
                    : 'bg-slate-50 border-slate-200 text-gray-500'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">
                    {isLengthConditionMet ? '✅' : '✏️'}
                  </span>
                  <span className="font-bold text-base">
                    조건 2: 20자 이상 작성
                  </span>
                </div>
                <span className="font-extrabold text-sm sm:text-base">
                  현재 {textLength} / 20자
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="explanation-textarea"
                className="block text-lg font-bold text-gray-800"
              >
                나의 {title} 탐구 설명 작성
              </label>
              <div className="relative">
                <textarea
                  id="explanation-textarea"
                  aria-label={`나의 ${title} 탐구 설명 입력칸`}
                  rows={4}
                  value={explanationText}
                  onChange={(e) => setExplanationText(e.target.value)}
                  placeholder={sentenceTemplate}
                  className="w-full p-4 sm:p-5 text-lg bg-slate-50 border-2 border-slate-200 rounded-2xl text-gray-900 placeholder:text-gray-400 focus:outline-hidden focus:border-blue-600 focus:ring-4 focus:ring-blue-100 focus:bg-white transition-all resize-y min-h-[120px]"
                />
                <div className="flex flex-wrap justify-between items-center gap-2 text-sm font-semibold text-gray-500 mt-2 px-1">
                  <span>
                    💡 문장 시작 틀을 활용하여 이론적 확률과의 관계를 설명해 보세요.
                  </span>
                  <span
                    className={`font-bold ${
                      isLengthConditionMet ? 'text-blue-600' : 'text-gray-400'
                    }`}
                  >
                    {textLength}자 작성됨 (최소 20자)
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-sm sm:text-base text-gray-500">
                {!isCountConditionMet
                  ? '⚠️ 2단계에서 1,000번 이상 던져야 제출할 수 있습니다.'
                  : !isLengthConditionMet
                  ? '⚠️ 설명을 20자 이상 작성해야 제출할 수 있습니다.'
                  : isSubmitted
                  ? '💡 다시 제출하면 이전 제출 기록이 덮어씌워집니다.'
                  : '✨ 조건이 모두 충족되었습니다. 제출하기 버튼을 눌러주세요.'}
              </p>

              <button
                type="button"
                onClick={handleExplanationSubmit}
                disabled={!canSubmit || isSubmitting}
                aria-label={isSubmitted ? `${title} 탐구 설명 수정하여 다시 제출하기` : `${title} 탐구 설명 제출하기`}
                className={`w-full sm:w-auto min-w-[200px] min-h-[48px] h-14 px-8 font-extrabold text-lg sm:text-xl rounded-2xl transition-all shadow-md active:scale-[0.99] flex items-center justify-center gap-2 focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
                  canSubmit && !isSubmitting
                    ? isSubmitted
                      ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shadow-blue-500/25'
                      : 'bg-orange-500 hover:bg-orange-600 text-white cursor-pointer shadow-orange-500/25'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                }`}
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <svg
                      className="animate-spin h-5 w-5 text-white"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8v8H4z"
                      />
                    </svg>
                    저장 중...
                  </span>
                ) : isSubmitted ? (
                  '수정하여 다시 제출하기'
                ) : (
                  '설명 제출하기 →'
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 성공 시 화면 아래쪽 "저장되었어요" 알림 (2초간 표시) */}
      {showSaveToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-6 py-3.5 bg-gray-900/90 text-white font-bold text-lg rounded-full shadow-2xl flex items-center gap-2.5 pointer-events-none transition-all duration-300"
        >
          <span className="text-xl">✅</span>
          <span>저장되었어요</span>
        </div>
      )}
    </div>
  );
}
