// From docs/assets/brand, render the background with GCC and ImageMagick.
// g++ -O3 -ffast-math -fopenmp -std=c++17 tower.cpp -o /tmp/tower
// /tmp/tower | magick ppm:- -sampling-factor 4:4:4 -quality 94 banner-shot.jpg
// Capture banner.html at 1600 by 640 after Inter and Geist Mono load. Export to ../hero.jpg at quality 89.

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
using namespace std;

struct Vec {
    float x, y, z;
    float operator[](int i) const { return i == 0 ? x : i == 1 ? y : z; }
    Vec operator+(Vec b) const { return {x+b.x,y+b.y,z+b.z}; }
    Vec operator-(Vec b) const { return {x-b.x,y-b.y,z-b.z}; }
    Vec operator*(float s) const { return {x*s,y*s,z*s}; }
    float dot(Vec b) const { return x*b.x+y*b.y+z*b.z; }
    Vec unit() const { return *this * (1/sqrt(dot(*this))); }
};

struct Box { Vec lo, hi, color; };
vector<Box> parts;

void model() {
    Vec chalk{1,.982,.946}, metal{.72,.71,.68}, coral{1.18,.156,.055};
    for (int floor=-5; floor<=5; floor++) {
        for (int bay=0; bay<3; bay++) {
            bool focus = floor==0 && bay==0;
            Vec wall = focus ? coral : chalk;
            Vec trim = focus ? Vec{1.3,.26,.105} : metal;
            Vec base{bay*2.0f,float(floor),focus ? 1.38f : 0.f};
            auto box = [&](float x,float y,float z,float w,float h,float depth,Vec color) {
                Vec low = base + Vec{x,y,z};
                parts.push_back({low,low+Vec{w,h,depth},color});
            };
            box(0,0,-2,2,.087,2,wall);
            box(.016,.087,-2,1.968,.913,1.42,wall);
            box(.016,.087,-.58,.078,.913,.58,wall);
            box(1.906,.087,-.58,.078,.913,.58,wall);
            box(.09,.92,-.58,1.82,.08,.57,wall);
            if (focus) box(0,1,-2,2,.07,2,wall);
            for(int i=0;i<5;i++) {
                float tint=.39f+.103f*((i+bay*3+floor+10)%5);
                Vec glass = focus ? Vec{.65,.068,.018} : Vec{tint*.89f,tint*.97f,tint};
                box(.1+i*.36,.1,-.577,.35,.8,.021,glass);
                box(.09+i*.36,.09,-.56,.019,.83,.05,trim);
            }
            box(.09,.415,-.054,1.82,.019,.028,trim);
            box(.09,.087,-.054,1.82,.025,.028,trim);
            for(int i=0;i<20;i++) box(.1+i*.094,.11,-.05,.012,.306,.016,trim);
            if ((floor+bay+6)%3==1) {
                for(int i=0;i<9;i++) box(1.4+i*.055,.087,-.17,.023,.84,.15,wall);
            }
            if (bay==2) {
                for(int i=0;i<24;i++) box(1.98,.087,-1.98+i*.055,.045,.91,.018,wall);
            }
        }
    }
}

struct Node { Box bounds; int left, right; };
vector<Node> tree;
int build(int start,int end) {
    Box b=parts[start];
    for(int i=start+1;i<end;i++) {
        auto p=parts[i];
        b.lo={min(b.lo.x,p.lo.x),min(b.lo.y,p.lo.y),min(b.lo.z,p.lo.z)};
        b.hi={max(b.hi.x,p.hi.x),max(b.hi.y,p.hi.y),max(b.hi.z,p.hi.z)};
    }
    int id=tree.size();
    tree.push_back({b,-1,-1});
    if(end-start==1) return id;
    Vec size=b.hi-b.lo;
    int axis=size.x>size.y ? 0 : 1;
    if(size.z>size[axis]) axis=2;
    int mid=(start+end)/2;
    nth_element(parts.begin()+start,parts.begin()+mid,parts.begin()+end,[axis](Box a,Box b){
        return (a.lo+a.hi)[axis]<(b.lo+b.hi)[axis];
    });
    tree[id].left=build(start,mid);
    tree[id].right=build(mid,end);
    return id;
}

struct Ray {
    Vec origin, inv, normal{}, color{};
    float distance;
    Ray(Vec p, Vec d, float limit):origin(p),inv{1/d.x,1/d.y,1/d.z},distance(limit){}
    bool hit(int id=0) {
        const auto& node=tree[id];
        const auto& box=node.bounds;
        float near=0,far=distance;
        int axis=0;
        for(int i=0;i<3;i++) {
            float a=(box.lo[i]-origin[i])*inv[i], b=(box.hi[i]-origin[i])*inv[i];
            if(a>b) swap(a,b);
            if(a>near) { near=a; axis=i; }
            far=min(far,b);
            if(near>=far) return false;
        }
        if(node.left>=0) {
            bool first=hit(node.left);
            return hit(node.right) || first;
        }
        distance=near;
        normal=Vec{float(axis==0),float(axis==1),float(axis==2)}*(inv[axis]>0?-1:1);
        color=box.color;
        return true;
    }
};

thread_local unsigned seed;
float jitter() {
    seed^=seed<<13;
    seed^=seed>>17;
    seed^=seed<<5;
    return seed*2.3283064e-10f;
}
Vec sphere() {
    Vec v;
    do { v={2*jitter()-1,2*jitter()-1,2*jitter()-1}; } while(v.dot(v)>1 || v.dot(v)<.00001);
    return v.unit();
}

Vec render(float x,float y) {
    Vec eye{.53,.415,.742}, right{.814,0,-.581}, up{-.241,.91,-.338};
    Vec origin=Vec{0,.5,0}+right*((x-910)/148)+up*((269-y)/148)+eye*15;
    Vec direction=eye*(-1);
    Ray primary(origin,direction,40);
    if(!primary.hit()) {
        float v=.92f-.134f*(x/1600)-.052f*(y/640);
        return {v,v+.002f,v+.01f};
    }
    Vec n=primary.normal, p=origin+direction*primary.distance+n*.0002;
    Ray ambient(p,(n+sphere()).unit(),2);
    float sky=ambient.hit()?ambient.distance/2:1;
    Vec sun=(Vec{-.72,.83,.46}+sphere()*.13).unit();
    float light=max(0.f,n.dot(sun));
    if(light>0 && Ray(p,sun,12).hit()) light=0;
    float diffuse=.155f+(.49f+.14f*n.y)*sky;
    Vec c=primary.color;
    return {c.x*(diffuse+light*.99f), c.y*(diffuse+light*.94f), c.z*(diffuse*1.065f+light*.86f)};
}

int main(int argc,char** argv) {
    int samples=argc>1?max(1,atoi(argv[1])):128;
    model();
    build(0,parts.size());
    const int width=1600,height=640;
    vector<unsigned char> pixels(width*height*3);
    #pragma omp parallel for schedule(dynamic)
    for(int y=0;y<height;y++) for(int x=0;x<width;x++) {
        seed=1+x+y*width;
        Vec sum{};
        for(int i=0;i<samples;i++) sum=sum+render(x+jitter(),y+jitter());
        float grain=(jitter()+jitter()-1)*3;
        for(int k=0;k<3;k++)
            pixels[(y*width+x)*3+k]=clamp(255*pow(sum[k]/samples,1/2.2)+grain,0.,255.);
    }
    printf("P6\n%d %d\n255\n",width,height);
    fwrite(pixels.data(),1,pixels.size(),stdout);
}
