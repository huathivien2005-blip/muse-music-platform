import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    let friendly = 'Đã có sự cố khi tải dữ liệu nền tảng. Vui lòng thử tải lại trang.';
    if (raw.includes('permission') || raw.includes('PERMISSION_DENIED')) {
      friendly = 'Phiên truy cập không đủ quyền thực hiện thao tác này. Vui lòng đăng nhập lại bằng Google.';
    }
    return { hasError: true, message: friendly };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F3EAF5] p-6 text-[#2D1B3D]">
          <div className="max-w-md rounded-[32px] p-8 text-center neu-extruded">
            <h1 className="font-display text-xl font-extrabold text-[#2D1B3D]">
              MUSE gặp sự cố đồng bộ dữ liệu
            </h1>
            <p className="mt-2 text-sm text-[#645378]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="neu-btn-primary mt-6 h-11 rounded-2xl px-6 text-xs font-bold text-white"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
