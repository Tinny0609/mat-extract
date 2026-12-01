param(
    [string]$TaskId = "286c6487-52fd-46ec-8b86-a77394da1a31",
    [int]$IntervalSeconds = 15,
    [int]$MaxAttempts = 120
)

$apiUrl = "http://localhost:3001/api/tasks/$TaskId"

Write-Host "=== 轮询任务状态 ===" -ForegroundColor Cyan
Write-Host "任务ID: $TaskId"
Write-Host ""

for ($i = 1; $i -le $MaxAttempts; $i++) {
    try {
        $response = Invoke-RestMethod -Uri $apiUrl -Method Get
        $task = $response.data
        
        if ($task) {
            Write-Host "[$i] 状态: $($task.status) | 阶段: $($task.progressStage) | 进度: $($task.progressCurrent)/$($task.progressTotal) | OCR: $($task.ocrStatus) | A: $($task.extractionAStatus) | B: $($task.extractionBStatus) | C: $($task.comparisonStatus)"
            
            if ($task.status -eq 'completed' -or $task.status -eq 'failed') {
                Write-Host ""
                Write-Host "=== 任务结束 ===" -ForegroundColor Yellow
                Write-Host "最终状态: $($task.status)" -ForegroundColor $(if ($task.status -eq 'completed') { 'Green' } else { 'Red' })
                
                if ($task.mergedResult) {
                    Write-Host ""
                    Write-Host "=== 提取结果（合并后）===" -ForegroundColor Green
                    try {
                        $merged = $task.mergedResult | ConvertFrom-Json
                        $count = if ($merged -is [array]) { $merged.Count } else { 1 }
                        Write-Host "记录条数: $count"
                        Write-Host ""
                        Write-Host "前2条记录预览:" -ForegroundColor Cyan
                        $preview = if ($merged -is [array]) { $merged | Select-Object -First 2 } else { $merged }
                        $preview | ConvertTo-Json -Depth 10 | ForEach-Object { $_.Substring(0, [Math]::Min($_.Length, 8000)) }
                    } catch {
                        $task.mergedResult.Substring(0, [Math]::Min($task.mergedResult.Length, 8000))
                    }
                }
                
                if ($task.errorMessage) {
                    Write-Host ""
                    Write-Host "错误信息: $($task.errorMessage)" -ForegroundColor Red
                }
                
                break
            }
        } else {
            Write-Host "[$i] 获取任务数据为空"
        }
    } catch {
        Write-Host "[$i] 请求失败: $($_.Exception.Message)" -ForegroundColor Red
    }
    
    Start-Sleep -Seconds $IntervalSeconds
}

if ($i -ge $MaxAttempts) {
    Write-Host "超时，任务未完成" -ForegroundColor Red
}
