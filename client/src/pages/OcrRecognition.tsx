import { useState, useEffect } from 'react';
import { Upload, Button, Card, Input, Row, Col, message, Space, Divider } from 'antd';
import { UploadOutlined, FileTextOutlined, PictureOutlined, ScanOutlined } from '@ant-design/icons';
import { processOcr, fetchOcrConfigs } from '../api';
import type { OcrConfig, OcrResult } from '../types';

const { TextArea } = Input;

export default function OcrRecognition() {
  const [ocrConfigs, setOcrConfigs] = useState<OcrConfig[]>([]);
  const [selectedConfig, setSelectedConfig] = useState<string>('');
  const [dpi, setDpi] = useState<number>(300);
  const [pages, setPages] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<OcrResult | null>(null);
  const [fileInfo, setFileInfo] = useState<{ name: string; size: number } | null>(null);
  const [recognizedText, setRecognizedText] = useState('');

  useEffect(() => {
    fetchOcrConfigs().then(res => {
      if (res && res.configs) {
        setOcrConfigs(res.configs);
        const primary = res.configs.find(c => c.isPrimary && c.enabled);
        if (primary) setSelectedConfig(primary.id);
      }
    }).catch(err => {
      console.error('Failed to fetch OCR configs:', err);
    });
  }, []);

  const handleFileChange = (info: any) => {
    const f = info.file;
    if (f && f.originFileObj) {
      setFileInfo({
        name: f.originFileObj.name,
        size: f.originFileObj.size,
      });
    }
  };

  const handleUpload = async () => {
    if (!fileInfo) {
      message.error('请先选择文件');
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.png,.jpg,.jpeg,.bmp,.tiff';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      setLoading(true);
      try {
        const response = await processOcr(file, selectedConfig || undefined, dpi, pages || undefined);
        if (response.success && response.data) {
          setResult(response.data);
          setRecognizedText(response.data.text);
          message.success('OCR识别成功');
        }
      } catch (error) {
        message.error('OCR识别失败: ' + (error as Error).message);
      } finally {
        setLoading(false);
      }
    };
    input.click();
  };

  const handleCopy = async () => {
    if (recognizedText) {
      await navigator.clipboard.writeText(recognizedText);
      message.success('已复制到剪贴板');
    }
  };

  return (
    <div>
      <Card title="OCR识别" variant="outlined">
        <Row gutter={16}>
          <Col span={12}>
            <div className="upload-area">
              <Upload
                accept=".pdf,.png,.jpg,.jpeg,.bmp,.tiff"
                fileList={fileInfo ? [{ uid: '1', name: fileInfo.name, status: 'done' }] : []}
                onChange={handleFileChange}
                beforeUpload={() => false}
                showUploadList
                maxCount={1}
              >
                <Button icon={<UploadOutlined />} disabled={loading}>
                  {fileInfo ? '重新选择文件' : '选择文件'}
                </Button>
              </Upload>
              <div className="file-info" style={{ marginTop: 16, color: '#666', fontSize: 14 }}>
                {fileInfo && (
                  <div>
                    <div><FileTextOutlined /> {fileInfo.name}</div>
                    <div>大小: {(fileInfo.size / 1024).toFixed(2)} KB</div>
                  </div>
                )}
                {!fileInfo && (
                  <div>支持格式: PDF, PNG, JPG, JPEG, BMP, TIFF</div>
                )}
              </div>
            </div>

            <div style={{ marginTop: 24 }}>
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>
                <PictureOutlined style={{ marginRight: 8 }} /> OCR配置
              </label>
              <select
                value={selectedConfig}
                onChange={(e) => setSelectedConfig(e.target.value)}
                className="ant-select-selection-item"
                style={{ width: '100%', height: 32, padding: '0 11px', borderRadius: 4, border: '1px solid #d9d9d9' }}
              >
                {ocrConfigs.filter(c => c.enabled).map(config => (
                  <option key={config.id} value={config.id}>
                    {config.name} ({config.provider}) {config.isPrimary && '(主力)'}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginTop: 16 }}>
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>
                DPI (分辨率)
              </label>
              <Input
                type="number"
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
                placeholder="默认300"
                style={{ width: 120 }}
              />
            </div>

            <div style={{ marginTop: 16 }}>
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>
                页码范围 (可选)
              </label>
              <Input
                value={pages}
                onChange={(e) => setPages(e.target.value)}
                placeholder="如: 1-5,7,9"
              />
              <span style={{ color: '#999', fontSize: 12 }}>留空表示识别全部页面</span>
            </div>

            <div style={{ marginTop: 24 }}>
              <Button
                type="primary"
                onClick={handleUpload}
                loading={loading}
                icon={<ScanOutlined />}
              >
                开始识别
              </Button>
            </div>
          </Col>

          <Col span={12}>
            <Card title="识别结果" variant="outlined">
              {result && (
                <div style={{ marginBottom: 16, padding: 12, background: '#f5f5f5', borderRadius: 4 }}>
                  <Space>
                    <span>页数: {result.pages} 页</span>
                    <span>|</span>
                    <span>识别引擎: {result.provider}</span>
                    {result.confidence && <span>|</span>}
                    {result.confidence && <span>置信度: {result.confidence}%</span>}
                    {result.duration && <span>|</span>}
                    {result.duration && <span>耗时: {result.duration}ms</span>}
                  </Space>
                </div>
              )}

              <TextArea
                value={recognizedText}
                onChange={(e) => setRecognizedText(e.target.value)}
                placeholder="识别结果将显示在这里..."
                rows={20}
                style={{ width: '100%' }}
              />

              <Divider />
              
              <Space>
                <Button onClick={handleCopy} disabled={!recognizedText}>
                  复制文本
                </Button>
                <Button
                  onClick={() => {
                    window.open(`/tasks/create?text=${encodeURIComponent(recognizedText)}`);
                  }}
                  type="primary"
                  disabled={!recognizedText}
                >
                  进入字段提取
                </Button>
              </Space>
            </Card>
          </Col>
        </Row>
      </Card>
    </div>
  );
}