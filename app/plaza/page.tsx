'use client';

import React, {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ChartOptions,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import Header from '@/components/Header';
import { getStudent, StudentInfo } from '@/lib/student';
import { getSummary, ClassSummaryResponse, LabSummary } from '@/lib/api';

// Chart.js 모듈 등록
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend
);

const PREDICTION_LABELS = [
  '0~9%',
  '10~19%',
  '20~29%',
  '30~39%',
  '40~49%',
  '50~59%',
  '60~69%',
  '70~79%',
  '80~89%',
  '90~99%',
  '100%',
];

const EMPTY_SUBSCRIBE = () => () => {};

export default function PlazaPage() {
  const router = useRouter();

  // Hydration 오류 없이 클라이언트 마운트 및 로그인 학생 정보 읽기
  const isClient = useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false
  );
  const student: StudentInfo | null = useMemo(
    () => (isClient ? getStudent() : null),
    [isClient]
  );
  const isAuthLoading = !isClient || !student;

  // 반 선택 및 탭 상태 (기본값: 로그인한 학생의 반)
  const [selectedClassOverride, setSelectedClassOverride] = useState<string | null>(null);
  const selectedClass = selectedClassOverride ?? String(student?.classNum || '1');
  const [activeTab, setActiveTab] = useState<'coin' | 'dice'>('coin');

  // 데이터 조회 상태
  const [summaryData, setSummaryData] = useState<ClassSummaryResponse | null>(null);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [chartUpdateMode, setChartUpdateMode] = useState<'none' | undefined>(undefined);

  // 교사/수업 제어 기능 상태
  const [hideResults, setHideResults] = useState<boolean>(false); // 결과 가리기 토글 (기본 꺼짐)
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true); // 10초마다 자동 새로고침 (기본 켜짐)
  const [isPresentationMode, setIsPresentationMode] = useState<boolean>(false); // 발표 모드

  // '모두 합치면' 그래프 공개 여부 및 왼쪽->오른쪽 그리기 애니메이션 상태
  const [revealedCumulativeTabs, setRevealedCumulativeTabs] = useState<{
    coin: boolean;
    dice: boolean;
  }>({
    coin: false,
    dice: false,
  });
  const [revealProgress, setRevealProgress] = useState<number>(0);
  const [animRunId, setAnimRunId] = useState<number>(0);

  // 네이티브 전체화면 추적 및 요청 중복/경합 방지용 ref
  const wasNativeFullscreenRef = useRef<boolean>(false);
  const hasLoadedClassDataRef = useRef<boolean>(false);
  const isFetchingRef = useRef<boolean>(false);
  const requestSeqRef = useRef<number>(0);

  // 1. 규칙 6: 학생 정보가 없으면 입장 화면(/)으로 이동
  useEffect(() => {
    if (isClient && !student) {
      router.replace('/');
    }
  }, [isClient, student, router]);

  // 2. 학급 요약 데이터 조회 함수
  // silent=true(자동 새로고침) 또는 기존 데이터가 있는 상태에서 새로고침 시 그래프를 재생성하지 않고 updateMode='none'으로 깜빡임 없이 데이터만 교체
  const fetchClassSummary = useCallback(
    async (classNo: string, options?: { silent?: boolean }) => {
      const isSilent = options?.silent ?? false;
      if (isSilent && isFetchingRef.current) return;

      const seq = ++requestSeqRef.current;
      isFetchingRef.current = true;

      if (!isSilent) {
        setIsFetching(true);
      }
      setFetchError(null);

      try {
        const data = await getSummary(classNo);
        if (seq !== requestSeqRef.current) return;

        if (isSilent || hasLoadedClassDataRef.current) {
          setChartUpdateMode('none');
        } else {
          setChartUpdateMode(undefined);
        }
        hasLoadedClassDataRef.current = true;

        setSummaryData((prev) => {
          if (!prev) return data;
          // 그래프 데이터가 동일할 경우 동일 참조를 유지해 차트 재갱신 자체를 방지
          const sameCoin =
            JSON.stringify(prev.lab1Coin) === JSON.stringify(data.lab1Coin);
          const sameDice =
            JSON.stringify(prev.lab1Dice) === JSON.stringify(data.lab1Dice);
          return {
            ...data,
            lab1Coin: sameCoin ? prev.lab1Coin : data.lab1Coin,
            lab1Dice: sameDice ? prev.lab1Dice : data.lab1Dice,
          };
        });
      } catch (err: unknown) {
        if (seq !== requestSeqRef.current) return;
        console.error('Failed to load class summary:', err);
        if (!isSilent) {
          setFetchError(
            err instanceof Error
              ? err.message
              : '학급 데이터를 불러오는 중 오류가 발생했습니다.'
          );
        }
      } finally {
        if (seq === requestSeqRef.current) {
          isFetchingRef.current = false;
          if (!isSilent) {
            setIsFetching(false);
          }
        }
      }
    },
    []
  );

  // 3. 반 선택 변경 또는 초기 진입 시 데이터 조회
  useEffect(() => {
    if (!isAuthLoading && selectedClass) {
      hasLoadedClassDataRef.current = false;
      const timerId = setTimeout(() => {
        void fetchClassSummary(selectedClass, { silent: false });
      }, 0);
      return () => clearTimeout(timerId);
    }
  }, [isAuthLoading, selectedClass, fetchClassSummary]);

  // 4. 10초마다 자동 새로고침 (기본 켜짐)
  useEffect(() => {
    if (isAuthLoading || !selectedClass || !autoRefresh) return;

    const timer = setInterval(() => {
      fetchClassSummary(selectedClass, { silent: true });
    }, 10000);

    return () => clearInterval(timer);
  }, [isAuthLoading, selectedClass, autoRefresh, fetchClassSummary]);

  // 5. '모두 합치면' 왼쪽부터 그려지는 애니메이션 실행
  useEffect(() => {
    if (animRunId === 0) return;

    let rafId = 0;
    const duration = 1500;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const raw = Math.min(1, elapsed / duration);
      // 왼쪽에서 오른쪽으로 일정하고 부드럽게 진행
      const eased = 1 - Math.pow(1 - raw, 1.35);
      setRevealProgress(eased);

      if (raw < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setRevealProgress(1);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [animRunId]);

  // 6. 발표 모드 진입/해제 및 Esc 키 / fullscreenchange 동기화
  const exitPresentationMode = useCallback(async () => {
    setIsPresentationMode(false);
    wasNativeFullscreenRef.current = false;

    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    try {
      if (doc.fullscreenElement && doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // 이미 전체 화면이 해제된 경우 등 무시
    }
  }, []);

  const enterPresentationMode = useCallback(async () => {
    setIsPresentationMode(true);

    const doc = document as Document & {
      webkitFullscreenEnabled?: boolean;
    };
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (doc.fullscreenEnabled && docEl.requestFullscreen) {
        await docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      }
    } catch {
      // 아이패드 사파리 등 전체 화면 미지원 브라우저에서는 글자와 그래프 크기만 확대
    }
  }, []);

  const togglePresentationMode = () => {
    if (isPresentationMode) {
      exitPresentationMode();
    } else {
      enterPresentationMode();
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      const isFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      if (isFs) {
        wasNativeFullscreenRef.current = true;
      } else if (wasNativeFullscreenRef.current) {
        wasNativeFullscreenRef.current = false;
        setIsPresentationMode(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPresentationMode) {
        exitPresentationMode();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPresentationMode, exitPresentationMode]);

  // 반 선택 변경 핸들러
  const handleClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextClass = e.target.value;
    setSelectedClassOverride(nextClass);
    setChartUpdateMode(undefined);
    setRevealedCumulativeTabs({ coin: false, dice: false });
    setRevealProgress(0);
    setAnimRunId(0);
  };

  // 탭 전환 핸들러
  const handleTabChange = (nextTab: 'coin' | 'dice') => {
    if (nextTab === activeTab) return;
    setActiveTab(nextTab);
    setAnimRunId(0);
    setRevealProgress(revealedCumulativeTabs[nextTab] ? 1 : 0);
  };

  // 새로고침 버튼 핸들러
  const handleRefresh = () => {
    fetchClassSummary(selectedClass, { silent: false });
  };

  // '모두 합치면 어떻게 될까?' 버튼 클릭 핸들러
  const handleRevealCumulative = () => {
    setRevealedCumulativeTabs((prev) => ({ ...prev, [activeTab]: true }));
    setRevealProgress(0);
    setAnimRunId((id) => id + 1);
  };

  // 현재 활성 탭 데이터
  const isCoin = activeTab === 'coin';
  const currentLab: LabSummary | null = summaryData
    ? isCoin
      ? summaryData.lab1Coin
      : summaryData.lab1Dice
    : null;

  const targetName = isCoin ? '앞면' : '1의 눈';
  const theoreticalPercentStr = isCoin ? '50%' : '16.7%';
  const theoreticalProb = isCoin ? 0.5 : 1 / 6;

  // 로그인한 학생의 결과 찾기 (번호는 내 결과를 매칭하는 데만 사용하고 화면에는 번호를 표시하지 않음)
  const myStat = currentLab?.perStudent.find(
    (s) => String(s.number) === String(student?.studentNum)
  );

  // 2번과 3번 아래 자동 문장 계산용 데이터
  const perStudentList = useMemo(() => currentLab?.perStudent || [], [currentLab]);
  const rates = useMemo(() => perStudentList.map((s) => s.rate * 100), [perStudentList]);
  const minRateStr = rates.length > 0 ? Math.min(...rates).toFixed(1) : '0.0';
  const maxRateStr = rates.length > 0 ? Math.max(...rates).toFixed(1) : '0.0';
  const totalTrialsStr = currentLab ? currentLab.totalTrials.toLocaleString() : '0';
  const classRateStr = currentLab ? (currentLab.classRate * 100).toFixed(1) : '0.0';

  // 발표 모드 여부에 따른 그래프 글자/점 크기
  const axisTitleSize = isPresentationMode ? 18 : 14;
  const axisTickSize = isPresentationMode ? 16 : 13;
  const legendFontSize = isPresentationMode ? 17 : 14;

  // -------------------------------------------------------------
  // 1. '우리 반의 처음 예측' 막대그래프 데이터 및 옵션 (useMemo로 참조 안정화)
  // -------------------------------------------------------------
  const predictions = currentLab?.predictions;
  const predictionChartData = useMemo(() => {
    const counts = predictions || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    return {
      labels: PREDICTION_LABELS,
      datasets: [
        {
          label: '예측 인원수 (명)',
          data: counts,
          backgroundColor: counts.map((_, idx) => {
            const isTheoreticalBucket = isCoin ? idx === 5 : idx === 1;
            return isTheoreticalBucket ? '#2563eb' : '#93c5fd';
          }),
          borderColor: '#2563eb',
          borderWidth: 1.5,
          borderRadius: 8,
        },
      ],
    };
  }, [predictions, isCoin]);

  const predictionChartOptions: ChartOptions<'bar'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => `${items[0].label} 예측`,
            label: (context) => `학생 수: ${context.parsed.y}명`,
          },
        },
      },
      scales: {
        x: {
          title: {
            display: true,
            text: '예측 비율 구간 (%)',
            font: { size: axisTitleSize, weight: 'bold' },
          },
          ticks: { font: { size: axisTickSize, weight: 'bold' } },
          grid: { display: false },
        },
        y: {
          title: {
            display: true,
            text: '인원수 (명)',
            font: { size: axisTitleSize, weight: 'bold' },
          },
          beginAtZero: true,
          ticks: {
            stepSize: 1,
            font: { size: axisTickSize },
          },
        },
      },
    }),
    [axisTitleSize, axisTickSize]
  );

  // -------------------------------------------------------------
  // 2. '한 명씩 보면' 학생별 상대도수 점 그래프 데이터 및 옵션
  // -------------------------------------------------------------
  const myStudentNum = student?.studentNum;
  const perStudentChartData = useMemo(() => {
    const studentNames = perStudentList.map((s) => s.nickname);
    const normalRadius = isPresentationMode ? 10 : 7;
    const myRadius = isPresentationMode ? 16 : 12;

    return {
      labels: studentNames,
      datasets: [
        {
          label: '학생별 상대도수',
          data: perStudentList.map((s) => s.rate),
          showLine: false,
          pointBackgroundColor: perStudentList.map((s) =>
            String(s.number) === String(myStudentNum) ? '#f97316' : '#2563eb'
          ),
          pointBorderColor: perStudentList.map((s) =>
            String(s.number) === String(myStudentNum) ? '#c2410c' : '#1d4ed8'
          ),
          pointBorderWidth: perStudentList.map((s) =>
            String(s.number) === String(myStudentNum) ? 3 : 1.5
          ),
          pointRadius: perStudentList.map((s) =>
            String(s.number) === String(myStudentNum) ? myRadius : normalRadius
          ),
          pointHoverRadius: perStudentList.map((s) =>
            String(s.number) === String(myStudentNum) ? myRadius + 3 : normalRadius + 2
          ),
        },
        {
          label: `이론값 (${theoreticalPercentStr})`,
          data: perStudentList.map(() => theoreticalProb),
          borderColor: '#f97316',
          borderWidth: 2,
          borderDash: [6, 6],
          pointRadius: 0,
          fill: false,
        },
      ],
    };
  }, [perStudentList, myStudentNum, isPresentationMode, theoreticalPercentStr, theoreticalProb]);

  const perStudentChartOptions: ChartOptions<'line'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            font: { size: legendFontSize, weight: 'bold' },
            usePointStyle: true,
          },
        },
        tooltip: {
          callbacks: {
            title: (items) => `${items[0].label} 학생`,
            label: (context) => {
              const val = Number(context.parsed.y);
              const percent = (val * 100).toFixed(1);
              return `${context.dataset.label}: ${percent}% (${val.toFixed(3)})`;
            },
          },
        },
      },
      scales: {
        x: {
          title: {
            display: true,
            text: '학생 닉네임',
            font: { size: axisTitleSize, weight: 'bold' },
          },
          ticks: {
            font: { size: axisTickSize, weight: 'bold' },
            maxRotation: 45,
            minRotation: 0,
          },
          grid: { display: false },
        },
        y: {
          min: 0,
          max: 1,
          title: {
            display: true,
            text: '상대도수',
            font: { size: axisTitleSize, weight: 'bold' },
          },
          ticks: {
            stepSize: 0.2,
            callback: (v) => `${(Number(v) * 100).toFixed(0)}%`,
            font: { size: axisTickSize },
          },
        },
      },
    }),
    [legendFontSize, axisTitleSize, axisTickSize]
  );

  // -------------------------------------------------------------
  // 3. '모두 합치면' cumulative 학급 누적 상대도수 꺾은선 그래프 데이터 및 옵션
  // -------------------------------------------------------------
  const cumulativeData = useMemo(() => currentLab?.cumulative || [], [currentLab]);
  const firstCumTrials = cumulativeData.length > 0 ? cumulativeData[0].trials : 0;
  const lastCumTrials =
    cumulativeData.length > 0 ? cumulativeData[cumulativeData.length - 1].trials : 0;
  const maxCumulativeTrials = Math.max(100, lastCumTrials);
  const isCumulativeRevealed = revealedCumulativeTabs[activeTab];

  const cumulativeChartData = useMemo(() => {
    let displayedPoints: Array<{ x: number; y: number; isTip?: boolean }> = [];

    if (cumulativeData.length === 0) {
      displayedPoints = [];
    } else if (
      revealProgress >= 1 ||
      cumulativeData.length === 1 ||
      lastCumTrials <= firstCumTrials
    ) {
      displayedPoints = cumulativeData.map((c) => ({
        x: c.trials,
        y: c.rate,
        isTip: false,
      }));
    } else {
      const targetX = firstCumTrials + (lastCumTrials - firstCumTrials) * revealProgress;
      let lastIdx = -1;
      for (let i = 0; i < cumulativeData.length; i++) {
        if (cumulativeData[i].trials <= targetX) {
          displayedPoints.push({
            x: cumulativeData[i].trials,
            y: cumulativeData[i].rate,
            isTip: false,
          });
          lastIdx = i;
        } else {
          break;
        }
      }
      if (lastIdx === -1) {
        displayedPoints.push({
          x: cumulativeData[0].trials,
          y: cumulativeData[0].rate,
          isTip: false,
        });
      } else if (lastIdx < cumulativeData.length - 1) {
        const pA = cumulativeData[lastIdx];
        const pB = cumulativeData[lastIdx + 1];
        if (pB.trials > pA.trials) {
          const frac = (targetX - pA.trials) / (pB.trials - pA.trials);
          displayedPoints.push({
            x: targetX,
            y: pA.rate + (pB.rate - pA.rate) * frac,
            isTip: true,
          });
        }
      }
    }

    const basePointRadius =
      cumulativeData.length > 25 ? (isPresentationMode ? 5 : 3) : isPresentationMode ? 7 : 5;

    return {
      datasets: [
        {
          label: '학급 누적 상대도수',
          data: displayedPoints.map((p) => ({ x: p.x, y: p.y })),
          borderColor: '#2563eb',
          backgroundColor: '#2563eb',
          borderWidth: isPresentationMode ? 4 : 3,
          pointRadius: displayedPoints.map((p) => (p.isTip ? 0 : basePointRadius)),
          pointHoverRadius: isPresentationMode ? 10 : 8,
          tension: 0.1,
        },
        {
          label: `이론값 (${theoreticalPercentStr})`,
          data: [
            { x: firstCumTrials, y: theoreticalProb },
            { x: maxCumulativeTrials, y: theoreticalProb },
          ],
          borderColor: '#f97316',
          borderWidth: isPresentationMode ? 3 : 2.5,
          borderDash: [6, 6],
          pointRadius: 0,
          fill: false,
        },
      ],
    };
  }, [
    cumulativeData,
    firstCumTrials,
    lastCumTrials,
    maxCumulativeTrials,
    revealProgress,
    isPresentationMode,
    theoreticalPercentStr,
    theoreticalProb,
  ]);

  const cumulativeChartOptions: ChartOptions<'line'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            font: { size: legendFontSize, weight: 'bold' },
            usePointStyle: true,
          },
        },
        tooltip: {
          callbacks: {
            label: (context) => {
              const raw = context.raw as { x: number; y: number };
              return `${context.dataset.label}: ${(raw.y * 100).toFixed(1)}% (누적 ${Math.round(raw.x).toLocaleString()}번)`;
            },
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          min: cumulativeData.length > 1 ? firstCumTrials : 0,
          max: maxCumulativeTrials,
          title: {
            display: true,
            text: '학급 누적 시행 횟수 (번)',
            font: { size: axisTitleSize, weight: 'bold' },
          },
          ticks: {
            callback: (v) => `${Number(v).toLocaleString()}번`,
            font: { size: axisTickSize },
          },
        },
        y: {
          min: 0,
          max: 1,
          title: {
            display: true,
            text: '누적 상대도수',
            font: { size: axisTitleSize, weight: 'bold' },
          },
          ticks: {
            stepSize: 0.2,
            callback: (v) => `${(Number(v) * 100).toFixed(0)}%`,
            font: { size: axisTickSize },
          },
        },
      },
    }),
    [
      legendFontSize,
      axisTitleSize,
      axisTickSize,
      cumulativeData.length,
      firstCumTrials,
      maxCumulativeTrials,
    ]
  );

  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-lg font-medium text-gray-600">
          <svg
            className="animate-spin h-6 w-6 text-blue-600"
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
          학생 정보를 확인하고 있습니다...
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen flex flex-col bg-slate-50 ${
        isPresentationMode ? 'text-xl' : ''
      }`}
    >
      {/* 공통 상단 바 (발표 모드 시 넓은 화면 확보를 위해 숨김) */}
      {!isPresentationMode && <Header showMenuButton={true} />}

      <main
        className={`flex-1 w-full mx-auto space-y-6 transition-all ${
          isPresentationMode
            ? 'max-w-[1600px] px-6 sm:px-10 py-6'
            : 'max-w-6xl px-4 sm:px-6 lg:px-8 py-8'
        }`}
      >
        {/* 상단 소개 및 타이틀 (발표 모드 시 화면 공간 확보를 위해 축소/숨김) */}
        {!isPresentationMode && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-blue-100 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-orange-100 text-orange-700 text-sm font-bold rounded-full mb-3">
                  <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
                  실시간 데이터 광장
                </div>
                <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
                  우리 반 실험 데이터 광장
                </h1>
                <p className="text-base sm:text-lg text-gray-600 mt-2 font-medium">
                  학급 친구들의 실험 결과를 모아 실시간으로 큰 수의 법칙을 함께 확인해요.
                </p>
              </div>

              <Link
                href="/lab1"
                aria-label="내 실험실 1로 이동"
                className="inline-flex items-center justify-center min-h-[48px] h-12 px-6 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-base sm:text-lg rounded-2xl transition-colors shrink-0 focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
              >
                내 실험실 바로가기 →
              </Link>
            </div>
          </div>
        )}

        {/* 상단 컨트롤 바: 반 선택, 마지막 갱신 시각, 새로고침, 결과 가리기, 자동 새로고침, 발표 모드 */}
        <div
          className={`bg-white rounded-2xl border border-slate-200 shadow-xs space-y-3 ${
            isPresentationMode ? 'p-5 sm:p-6 border-2 border-blue-200' : 'p-4 sm:p-5'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* 반 선택 드롭다운 */}
            <div className="flex items-center gap-3">
              <label
                htmlFor="class-select"
                className={`font-bold text-gray-700 whitespace-nowrap ${
                  isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                }`}
              >
                학급 선택:
              </label>
              <div className="relative">
                <select
                  id="class-select"
                  aria-label="조회할 학급 반 선택"
                  value={selectedClass}
                  onChange={handleClassChange}
                  disabled={isFetching}
                  className={`appearance-none min-h-[48px] h-12 pl-4 pr-10 bg-slate-50 border-2 border-slate-200 hover:border-blue-500 focus:outline-hidden focus:border-blue-600 focus:ring-4 focus:ring-blue-100 focus:bg-white text-gray-900 font-extrabold rounded-xl transition-all cursor-pointer disabled:cursor-not-allowed ${
                    isPresentationMode ? 'text-xl sm:text-2xl h-14' : 'text-lg'
                  }`}
                >
                  <option value="1">1반</option>
                  <option value="2">2반</option>
                  <option value="3">3반</option>
                  <option value="4">4반</option>
                  <option value="5">5반</option>
                  <option value="6">6반</option>
                  <option value="99">99반 (테스트)</option>
                </select>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-500 font-bold"
                >
                  ▼
                </div>
              </div>
              {student?.classNum && String(student.classNum) === selectedClass && (
                <span className="px-2.5 py-1 bg-blue-100 text-blue-700 font-bold text-xs sm:text-sm rounded-lg">
                  내 학급
                </span>
              )}
            </div>

            {/* 마지막 갱신 시각, 새로고침, 발표 모드 버튼 */}
            <div className="flex flex-wrap items-center gap-3 ml-auto sm:ml-0">
              <span
                className={`text-gray-500 font-semibold ${
                  isPresentationMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                }`}
              >
                {summaryData?.updatedAt
                  ? `마지막 갱신: ${summaryData.updatedAt}`
                  : isFetching
                  ? '데이터 조회 중...'
                  : '-'}
              </span>

              <button
                type="button"
                onClick={handleRefresh}
                disabled={isFetching}
                aria-label="학급 데이터 새로고침"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] h-12 px-5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-bold text-base sm:text-lg rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer disabled:cursor-not-allowed focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
              >
                <svg
                  className={`w-5 h-5 ${isFetching ? 'animate-spin' : ''}`}
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2.5"
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                <span>{isFetching ? '갱신 중...' : '새로고침'}</span>
              </button>

              <button
                type="button"
                onClick={togglePresentationMode}
                aria-label={isPresentationMode ? '발표 모드 해제' : '발표 모드 켜기'}
                className={`inline-flex items-center justify-center gap-2 min-h-[48px] h-12 px-5 font-bold text-base sm:text-lg rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
                  isPresentationMode
                    ? 'bg-orange-500 hover:bg-orange-600 text-white'
                    : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-2 border-blue-200'
                }`}
              >
                <span>{isPresentationMode ? '🖥️ 발표 모드 해제 (Esc)' : '🖥️ 발표 모드'}</span>
              </button>
            </div>
          </div>

          {/* 교사용 수업 제어 토글 줄: 결과 가리기 & 10초마다 자동 새로고침 */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-4 sm:gap-6">
            {/* 결과 가리기 토글 (기본 꺼짐) */}
            <button
              type="button"
              role="switch"
              aria-checked={hideResults}
              aria-label="결과 가리기 토글"
              onClick={() => setHideResults((prev) => !prev)}
              className={`min-h-[48px] px-4 py-2 rounded-xl border-2 font-bold flex items-center gap-3 transition-colors cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-orange-300 ${
                hideResults
                  ? 'bg-orange-50 border-orange-400 text-orange-800'
                  : 'bg-slate-50 border-slate-200 text-gray-700 hover:bg-slate-100'
              } ${isPresentationMode ? 'text-lg sm:text-xl' : 'text-base sm:text-lg'}`}
            >
              <span
                className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center shrink-0 ${
                  hideResults ? 'bg-orange-500 justify-end' : 'bg-slate-300 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </span>
              <span>🙈 결과 가리기</span>
            </button>

            {/* 10초마다 자동 새로고침 토글 (기본 켜짐) */}
            <button
              type="button"
              role="switch"
              aria-checked={autoRefresh}
              aria-label="10초마다 자동 새로고침 토글"
              onClick={() => setAutoRefresh((prev) => !prev)}
              className={`min-h-[48px] px-4 py-2 rounded-xl border-2 font-bold flex items-center gap-3 transition-colors cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
                autoRefresh
                  ? 'bg-blue-50 border-blue-400 text-blue-800'
                  : 'bg-slate-50 border-slate-200 text-gray-700 hover:bg-slate-100'
              } ${isPresentationMode ? 'text-lg sm:text-xl' : 'text-base sm:text-lg'}`}
            >
              <span
                className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center shrink-0 ${
                  autoRefresh ? 'bg-blue-600 justify-end' : 'bg-slate-300 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </span>
              <span>🔄 10초마다 자동 새로고침</span>
            </button>
          </div>
        </div>

        {/* 탭 2개: 동전 | 주사위 (동일 구성) */}
        <div
          role="tablist"
          aria-label="학급 데이터 실험 탭 선택"
          className="flex flex-wrap border-b-2 border-slate-200 gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'coin'}
            aria-label="동전 던지기 결과 탭"
            onClick={() => handleTabChange('coin')}
            className={`min-h-[48px] px-6 sm:px-8 py-3.5 font-extrabold rounded-t-2xl transition-all flex items-center gap-2 cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
              isPresentationMode ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
            } ${
              activeTab === 'coin'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-white text-gray-600 hover:bg-slate-100 hover:text-gray-900'
            }`}
          >
            <span>🪙</span>
            <span>동전 던지기</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'dice'}
            aria-label="주사위 굴리기 결과 탭"
            onClick={() => handleTabChange('dice')}
            className={`min-h-[48px] px-6 sm:px-8 py-3.5 font-extrabold rounded-t-2xl transition-all flex items-center gap-2 cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
              isPresentationMode ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
            } ${
              activeTab === 'dice'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-white text-gray-600 hover:bg-slate-100 hover:text-gray-900'
            }`}
          >
            <span>🎲</span>
            <span>주사위 굴리기</span>
          </button>
        </div>

        {/* 에러 안내 */}
        {fetchError && (
          <div className="bg-orange-50 border-2 border-orange-300 text-orange-800 p-5 rounded-2xl font-bold flex items-center gap-3">
            <span className="text-2xl">⚠️</span>
            <p>{fetchError}</p>
          </div>
        )}

        {/* 데이터 유무에 따른 본문 분기 */}
        {!currentLab || currentLab.participants === 0 ? (
          /* 데이터가 없을 때: "아직 제출한 친구가 없어요" */
          <div className="bg-white rounded-3xl p-12 sm:p-16 border-2 border-dashed border-slate-300 text-center space-y-4">
            <div className="text-6xl animate-bounce">
              {isCoin ? '🪙' : '🎲'}
            </div>
            <h2
              className={`font-extrabold text-gray-800 ${
                isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
              }`}
            >
              아직 제출한 친구가 없어요
            </h2>
            <p
              className={`text-gray-500 max-w-md mx-auto ${
                isPresentationMode ? 'text-xl sm:text-2xl' : 'text-lg'
              }`}
            >
              {selectedClass}반 친구들이 실험실 1에서 탐구를 완료하고 설명을 제출하면
              이곳에 실시간으로 데이터가 모여요!
            </p>
            <div className="pt-2">
              <Link
                href="/lab1"
                aria-label="내가 먼저 실험 제출하러 가기"
                className="inline-flex items-center justify-center min-h-[48px] h-12 px-8 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-lg rounded-2xl shadow-md transition-colors focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
              >
                내가 먼저 실험 제출하기 →
              </Link>
            </div>
          </div>
        ) : (
          /* 데이터가 있을 때 화면 구성 */
          <div className="space-y-8">
            {/* 상단 요약 결과 영역 (결과 가리기 켜면 "잠시 후 공개!" 가림막으로 덮음) */}
            {hideResults ? (
              <div className="relative overflow-hidden rounded-3xl border-2 border-dashed border-blue-300 bg-blue-50/70 p-8 sm:p-10 text-center">
                <div className="inline-flex flex-col items-center gap-2 bg-white/95 px-8 py-6 rounded-2xl shadow-sm border border-blue-200">
                  <span className="text-4xl">🙈</span>
                  <p
                    className={`font-extrabold text-blue-700 ${
                      isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                    }`}
                  >
                    잠시 후 공개!
                  </p>
                  <p
                    className={`text-gray-600 font-semibold ${
                      isPresentationMode ? 'text-lg sm:text-xl' : 'text-base sm:text-lg'
                    }`}
                  >
                    먼저 아래에서 우리 반 친구들의 처음 예측을 함께 살펴봐요.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* 큰 숫자 카드 3개 */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
                  {/* 카드 1: 참여한 친구 N명 */}
                  <div
                    className={`bg-white rounded-3xl border-2 border-blue-100 shadow-sm hover:shadow-md transition-all flex flex-col justify-between ${
                      isPresentationMode ? 'p-8 sm:p-10' : 'p-6 sm:p-8'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span
                          className={`font-bold text-gray-500 ${
                            isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                          }`}
                        >
                          참여한 친구
                        </span>
                        <span className={isPresentationMode ? 'text-3xl' : 'text-2xl'}>👥</span>
                      </div>
                      <div
                        className={`font-black text-blue-600 tracking-tight ${
                          isPresentationMode ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl'
                        }`}
                      >
                        {currentLab.participants}
                        <span
                          className={`font-extrabold text-gray-800 ml-1 ${
                            isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                          }`}
                        >
                          명
                        </span>
                      </div>
                    </div>
                    <p
                      className={`text-gray-500 font-semibold mt-4 pt-3 border-t border-slate-100 ${
                        isPresentationMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                      }`}
                    >
                      {summaryData?.students
                        ? `입장 학생 ${summaryData.students}명 중 최종 제출 완료`
                        : '최종 탐구 설명 제출 완료'}
                    </p>
                  </div>

                  {/* 카드 2: 우리 반 전체 시행 N번 */}
                  <div
                    className={`bg-white rounded-3xl border-2 border-slate-200 shadow-sm hover:shadow-md transition-all flex flex-col justify-between ${
                      isPresentationMode ? 'p-8 sm:p-10' : 'p-6 sm:p-8'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span
                          className={`font-bold text-gray-500 ${
                            isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                          }`}
                        >
                          우리 반 전체 시행
                        </span>
                        <span className={isPresentationMode ? 'text-3xl' : 'text-2xl'}>🔄</span>
                      </div>
                      <div
                        className={`font-black text-gray-900 tracking-tight ${
                          isPresentationMode ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl'
                        }`}
                      >
                        {currentLab.totalTrials.toLocaleString()}
                        <span
                          className={`font-extrabold text-gray-800 ml-1 ${
                            isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                          }`}
                        >
                          번
                        </span>
                      </div>
                    </div>
                    <p
                      className={`text-gray-500 font-semibold mt-4 pt-3 border-t border-slate-100 ${
                        isPresentationMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                      }`}
                    >
                      {targetName} 총 {currentLab.totalHits.toLocaleString()}회 등장
                    </p>
                  </div>

                  {/* 카드 3: 우리 반 상대도수 OO.O% (이론값 50% / 16.7%) */}
                  <div
                    className={`bg-white rounded-3xl border-2 border-orange-200 shadow-sm hover:shadow-md transition-all flex flex-col justify-between ${
                      isPresentationMode ? 'p-8 sm:p-10' : 'p-6 sm:p-8'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span
                          className={`font-bold text-gray-500 ${
                            isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                          }`}
                        >
                          우리 반 상대도수
                        </span>
                        <span className={isPresentationMode ? 'text-3xl' : 'text-2xl'}>🎯</span>
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span
                          className={`font-black text-orange-500 tracking-tight ${
                            isPresentationMode ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl'
                          }`}
                        >
                          {(currentLab.classRate * 100).toFixed(1)}%
                        </span>
                        <span
                          className={`font-extrabold text-gray-600 ${
                            isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                          }`}
                        >
                          (이론값 {theoreticalPercentStr})
                        </span>
                      </div>
                    </div>
                    <div
                      className={`mt-4 pt-3 border-t border-slate-100 flex items-center justify-between font-bold ${
                        isPresentationMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                      }`}
                    >
                      <span className="text-gray-500">소수 셋째 자리:</span>
                      <span
                        className={`text-orange-600 font-mono ${
                          isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                        }`}
                      >
                        {currentLab.classRate.toFixed(3)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 로그인한 학생에게 표시되는 내 결과 카드 */}
                <div className="bg-blue-50/80 border-2 border-blue-200 rounded-3xl p-6 sm:p-7 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className={isPresentationMode ? 'text-4xl' : 'text-3xl'}>🏅</span>
                      <div>
                        <div
                          className={`font-extrabold text-blue-700 ${
                            isPresentationMode ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'
                          }`}
                        >
                          {student?.nickname} 학생의 개인 실험 결과
                        </div>
                        <div
                          className={`font-extrabold text-gray-900 mt-0.5 ${
                            isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                          }`}
                        >
                          {myStat ? (
                            <>
                              내 결과:{' '}
                              <span className="text-blue-600 font-black">
                                {(myStat.rate * 100).toFixed(1)}%
                              </span>{' '}
                              <span
                                className={`font-bold text-gray-600 ${
                                  isPresentationMode ? 'text-2xl' : 'text-lg sm:text-xl'
                                }`}
                              >
                                (시행 {myStat.trials.toLocaleString()}번)
                              </span>
                            </>
                          ) : (
                            <span className="text-gray-500 text-xl sm:text-2xl font-bold">
                              내 결과: 아직 제출하지 않았어요
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {!myStat && (
                      <Link
                        href="/lab1"
                        aria-label="실험 제출하러 가기"
                        className="inline-flex items-center justify-center min-h-[48px] h-12 px-6 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-base sm:text-lg rounded-2xl shadow-sm transition-colors shrink-0 focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
                      >
                        실험 제출하러 가기 →
                      </Link>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* ============================================================= */}
            {/* 1. '우리 반의 처음 예측': 예측 구간별 인원 막대그래프 (결과 가리기 켜도 항상 표시) */}
            {/* ============================================================= */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`rounded-full bg-blue-600 text-white font-black flex items-center justify-center shrink-0 ${
                      isPresentationMode ? 'w-10 h-10 text-2xl' : 'w-8 h-8 text-lg'
                    }`}
                  >
                    1
                  </span>
                  <h3
                    className={`font-extrabold text-gray-900 tracking-tight ${
                      isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                    }`}
                  >
                    우리 반의 처음 예측
                  </h3>
                </div>
                <span
                  className={`font-bold text-blue-600 bg-blue-50 px-3 py-1 rounded-full w-fit ${
                    isPresentationMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                  }`}
                >
                  진한 파란색: 이론값({theoreticalPercentStr}) 구간
                </span>
              </div>
              <p
                className={`text-gray-600 ${
                  isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                }`}
              >
                우리 반 친구들이 실험을 시작하기 전 예상했던 {targetName}의 비율 분포입니다.
              </p>
              <div
                className={`w-full pt-2 ${
                  isPresentationMode ? 'h-[420px] sm:h-[500px]' : 'h-72 sm:h-80'
                }`}
              >
                <Bar
                  data={predictionChartData}
                  options={predictionChartOptions}
                  updateMode={chartUpdateMode}
                />
              </div>
            </div>

            {/* ============================================================= */}
            {/* 2번, 3번 그래프 및 결과 영역 (결과 가리기 켜면 "잠시 후 공개!" 가림막으로 덮음) */}
            {/* ============================================================= */}
            {hideResults ? (
              <div className="relative overflow-hidden rounded-3xl border-2 border-dashed border-blue-300 bg-blue-50/70 p-12 sm:p-20 text-center">
                <div className="inline-flex flex-col items-center gap-3 bg-white/95 px-10 py-8 rounded-3xl shadow-md border border-blue-200">
                  <span className="text-5xl">🙈</span>
                  <h3
                    className={`font-extrabold text-blue-700 ${
                      isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                    }`}
                  >
                    잠시 후 공개!
                  </h3>
                  <p
                    className={`text-gray-600 font-semibold max-w-md ${
                      isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                    }`}
                  >
                    학생별 실험 결과와 우리 반 전체 합산 결과는 선생님이 가림막을 열면 공개됩니다.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* 2. '한 명씩 보면': 학생별 상대도수 점 그래프 */}
                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`rounded-full bg-blue-600 text-white font-black flex items-center justify-center shrink-0 ${
                          isPresentationMode ? 'w-10 h-10 text-2xl' : 'w-8 h-8 text-lg'
                        }`}
                      >
                        2
                      </span>
                      <h3
                        className={`font-extrabold text-gray-900 tracking-tight ${
                          isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                        }`}
                      >
                        한 명씩 보면
                      </h3>
                    </div>
                    <div
                      className={`flex items-center gap-2 font-bold ${
                        isPresentationMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-orange-100 text-orange-800 rounded-full">
                        <span className="w-3 h-3 rounded-full bg-orange-500" />
                        내 점 (주황색)
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-100 text-blue-800 rounded-full">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                        친구들
                      </span>
                    </div>
                  </div>
                  <p
                    className={`text-gray-600 ${
                      isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                    }`}
                  >
                    개인별 실험 결과(상대도수)를 비교해 보세요. 각자 던진 결과는 이론값({theoreticalPercentStr}) 주변에 흩어져 있습니다.
                  </p>
                  <div
                    className={`w-full pt-2 ${
                      isPresentationMode ? 'h-[440px] sm:h-[520px]' : 'h-80 sm:h-96'
                    }`}
                  >
                    <Line
                      data={perStudentChartData}
                      options={perStudentChartOptions}
                      updateMode={chartUpdateMode}
                    />
                  </div>
                </div>

                {/* 3. '모두 합치면': 처음엔 버튼만 보이고 누르면 왼쪽부터 그려지는 애니메이션 */}
                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`rounded-full bg-blue-600 text-white font-black flex items-center justify-center shrink-0 ${
                          isPresentationMode ? 'w-10 h-10 text-2xl' : 'w-8 h-8 text-lg'
                        }`}
                      >
                        3
                      </span>
                      <h3
                        className={`font-extrabold text-gray-900 tracking-tight ${
                          isPresentationMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                        }`}
                      >
                        모두 합치면
                      </h3>
                    </div>
                    {isCumulativeRevealed && (
                      <span
                        className={`font-bold text-orange-700 bg-orange-50 px-3 py-1 rounded-full border border-orange-200 w-fit ${
                          isPresentationMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                        }`}
                      >
                        주황색 점선: 이론값({theoreticalPercentStr})
                      </span>
                    )}
                  </div>

                  {!isCumulativeRevealed ? (
                    <div className="py-12 sm:py-16 flex flex-col items-center justify-center bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200">
                      <button
                        type="button"
                        onClick={handleRevealCumulative}
                        aria-label="모두 합치면 어떻게 될까 결과 그래프 보기"
                        className={`inline-flex items-center justify-center gap-2 min-h-[48px] bg-orange-500 hover:bg-orange-600 text-white font-extrabold rounded-2xl shadow-lg hover:shadow-xl transition-all active:scale-95 cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-orange-300 ${
                          isPresentationMode
                            ? 'h-16 px-10 text-2xl sm:text-3xl'
                            : 'h-14 px-8 text-xl sm:text-2xl'
                        }`}
                      >
                        <span>📈</span>
                        <span>모두 합치면 어떻게 될까?</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <p
                        className={`text-gray-600 ${
                          isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                        }`}
                      >
                        우리 반 친구들의 실험 횟수를 한 명씩 누적하여 합산할수록, 상대도수가 이론값 점선에 어떻게 수렴하는지 확인해 보세요.
                      </p>
                      <div
                        className={`w-full pt-2 ${
                          isPresentationMode ? 'h-[440px] sm:h-[520px]' : 'h-80 sm:h-96'
                        }`}
                      >
                        <Line
                          data={cumulativeChartData}
                          options={cumulativeChartOptions}
                          updateMode="none"
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* 2번과 3번 아래 자동 문장 */}
                <div className="bg-blue-50/70 border-2 border-blue-300 rounded-3xl p-6 sm:p-8 shadow-sm text-center">
                  <div
                    className={`inline-block px-4 py-1.5 bg-blue-600 text-white font-extrabold rounded-full mb-3 shadow-xs ${
                      isPresentationMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                    }`}
                  >
                    💡 우리 반의 탐구 발견
                  </div>
                  <p
                    className={`font-extrabold text-gray-900 leading-relaxed max-w-5xl mx-auto ${
                      isPresentationMode
                        ? 'text-2xl sm:text-3xl md:text-4xl'
                        : 'text-xl sm:text-2xl md:text-3xl'
                    }`}
                  >
                    &ldquo;한 명씩 보면{' '}
                    <span className="text-orange-600 underline decoration-orange-400 decoration-4 underline-offset-4 font-black">
                      {minRateStr}%
                    </span>
                    부터{' '}
                    <span className="text-orange-600 underline decoration-orange-400 decoration-4 underline-offset-4 font-black">
                      {maxRateStr}%
                    </span>
                    까지 흩어져 있지만, 우리 반{' '}
                    <span className="text-blue-600 underline decoration-blue-400 decoration-4 underline-offset-4 font-black">
                      {totalTrialsStr}번
                    </span>
                    을 모두 합치면{' '}
                    <span className="text-blue-600 underline decoration-blue-400 decoration-4 underline-offset-4 font-black">
                      {classRateStr}%
                    </span>
                    예요.&rdquo;
                  </p>
                  <p
                    className={`text-gray-600 font-semibold mt-3 ${
                      isPresentationMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                    }`}
                  >
                    시행 횟수가 많아질수록 상대도수가 이론적 확률({theoreticalPercentStr})에 가까워지는 큰 수의 법칙을 보여줍니다.
                  </p>
                </div>

                {/* 참여한 친구들의 결과 목록 (화면에는 닉네임만 쓰고 번호는 표시하지 않음) */}
                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">✨</span>
                      <h3
                        className={`font-extrabold text-gray-900 ${
                          isPresentationMode ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                        }`}
                      >
                        함께한 친구들의 탐구 결과
                      </h3>
                    </div>
                    <span
                      className={`font-bold text-gray-500 ${
                        isPresentationMode ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'
                      }`}
                    >
                      총 {currentLab.perStudent.length}명 참여
                    </span>
                  </div>

                  {/* 개인정보 보호: 번호는 배제하고 오직 닉네임, 시행 횟수, 상대도수만 표기 */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 pt-2">
                    {currentLab.perStudent.map((item, idx) => {
                      const isMe = String(item.number) === String(student?.studentNum);
                      return (
                        <div
                          key={`student-stat-${idx}`}
                          className={`p-4 rounded-2xl border transition-all flex items-center justify-between ${
                            isMe
                              ? 'bg-blue-50 border-blue-300 ring-2 ring-blue-500/20'
                              : 'bg-slate-50/70 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-lg">{isMe ? '⭐' : '👤'}</span>
                            <span
                              className={`font-extrabold text-gray-900 ${
                                isPresentationMode ? 'text-xl' : 'text-lg'
                              }`}
                            >
                              {item.nickname}
                              {isMe && (
                                <span className="ml-1.5 px-2 py-0.5 bg-blue-600 text-white text-xs font-bold rounded-full">
                                  나
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="text-right">
                            <div
                              className={`font-black text-blue-600 ${
                                isPresentationMode ? 'text-xl' : 'text-lg'
                              }`}
                            >
                              {(item.rate * 100).toFixed(1)}%
                            </div>
                            <div
                              className={`font-semibold text-gray-500 ${
                                isPresentationMode ? 'text-base' : 'text-xs sm:text-sm'
                              }`}
                            >
                              {item.trials.toLocaleString()}번
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
