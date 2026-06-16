export function LoadingScreen() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-background">
      <div className="text-6xl mb-4 animate-pulse">🩺</div>
      <div className="flex gap-2">
        <div className="h-3 w-3 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
        <div className="h-3 w-3 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
        <div className="h-3 w-3 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
      </div>
      <p className="mt-4 text-muted-foreground animate-pulse">جاري التحميل...</p>
    </div>
  );
}
