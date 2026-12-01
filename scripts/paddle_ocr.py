import sys
import os

try:
    from paddleocr import PaddleOCR
except ImportError:
    print("PaddleOCR not installed. Please install with: pip install paddlepaddle paddleocr")
    sys.exit(1)

def recognize(image_path):
    if not os.path.exists(image_path):
        print(f"Error: File not found: {image_path}")
        sys.exit(1)
    
    ocr = PaddleOCR(use_angle_cls=True, lang='ch', show_log=False)
    
    result = ocr.ocr(image_path, cls=True)
    lines = []
    
    for idx in range(len(result)):
        res = result[idx]
        if res:
            for line in res:
                lines.append(line[1][0])
    
    return '\n'.join(lines)

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Usage: python paddle_ocr.py <image_path>")
        sys.exit(1)
    
    image_path = sys.argv[1]
    print(recognize(image_path))